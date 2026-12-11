// Package comfy is a constrained HTTP client for one configured ComfyUI origin.
// It never follows redirects and refuses private targets unless the operator
// explicitly marks the origin as internal.
package comfy

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

var (
	ErrBlocked   = errors.New("ComfyUI target is not allowed")
	ErrInsecure  = errors.New("ComfyUI public origin must use HTTPS")
	ErrBadOrigin = errors.New("ComfyUI origin is invalid")
	ErrTooLarge  = errors.New("ComfyUI response is too large")
)

type Options struct {
	Origin       string
	AllowPrivate bool
	Timeout      time.Duration
	MaxResponse  int64
}

type Client struct {
	base         *url.URL
	allowPrivate bool
	maxResponse  int64
	http         *http.Client
}

type Response struct {
	Status      int
	Body        []byte
	ContentType string
}

func New(options Options) (*Client, error) {
	base, err := url.Parse(strings.TrimSpace(options.Origin))
	if err != nil || base.Scheme == "" || base.Host == "" {
		return nil, ErrBadOrigin
	}
	if base.Scheme != "http" && base.Scheme != "https" {
		return nil, ErrBadOrigin
	}
	if base.User != nil || base.RawQuery != "" || base.Fragment != "" || (base.Path != "" && base.Path != "/") {
		return nil, ErrBadOrigin
	}
	if base.Scheme == "http" && !options.AllowPrivate {
		return nil, ErrInsecure
	}
	if options.Timeout <= 0 {
		options.Timeout = 15 * time.Second
	}
	if options.MaxResponse <= 0 {
		options.MaxResponse = 8 << 20
	}

	dialer := &net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}
	transport := &http.Transport{
		Proxy:                 nil,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          4,
		IdleConnTimeout:       30 * time.Second,
		TLSHandshakeTimeout:   5 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			ips, err := net.DefaultResolver.LookupIP(ctx, "ip", host)
			if err != nil {
				return nil, err
			}

			var lastErr error
			for _, ip := range ips {
				blocked, private := classify(ip)
				if blocked {
					return nil, fmt.Errorf("%w: blocked address", ErrBlocked)
				}
				if private && !options.AllowPrivate {
					return nil, fmt.Errorf("%w: private address", ErrBlocked)
				}
				if !private && base.Scheme != "https" {
					return nil, ErrInsecure
				}
				if !private && port != "443" && port != "80" {
					return nil, fmt.Errorf("%w: public port %s", ErrBlocked, port)
				}
				conn, err := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
				if err == nil {
					return conn, nil
				}
				lastErr = err
			}
			if lastErr == nil {
				lastErr = fmt.Errorf("no address for %s", host)
			}

			return nil, lastErr
		},
	}

	return &Client{
		base:         base,
		allowPrivate: options.AllowPrivate,
		maxResponse:  options.MaxResponse,
		http: &http.Client{
			Transport: transport,
			Timeout:   options.Timeout,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}, nil
}

func (c *Client) AllowPrivate() bool { return c.allowPrivate }

func (c *Client) Get(ctx context.Context, path string) (Response, error) {
	return c.do(ctx, http.MethodGet, path, nil)
}

func (c *Client) PostJSON(ctx context.Context, path string, payload any) (Response, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return Response{}, err
	}
	if len(encoded) > 4<<20 {
		return Response{}, ErrTooLarge
	}

	return c.do(ctx, http.MethodPost, path, encoded)
}

func (c *Client) do(ctx context.Context, method, path string, body []byte) (Response, error) {
	if !strings.HasPrefix(path, "/") || strings.ContainsAny(path, "\r\n") {
		return Response{}, ErrBadOrigin
	}
	request, err := http.NewRequestWithContext(ctx, method, c.base.String()+path, bytes.NewReader(body))
	if err != nil {
		return Response{}, err
	}
	request.Header.Set("Accept", "application/json, image/*")
	request.Header.Set("User-Agent", "NuLaunchpad-ComfyUI-Gateway/"+strconv.Itoa(1))
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}

	response, err := c.http.Do(request)
	if err != nil {
		return Response{}, err
	}
	defer response.Body.Close()

	read, err := io.ReadAll(io.LimitReader(response.Body, c.maxResponse+1))
	if err != nil {
		return Response{}, err
	}
	if int64(len(read)) > c.maxResponse {
		return Response{}, ErrTooLarge
	}

	return Response{Status: response.StatusCode, Body: read, ContentType: response.Header.Get("Content-Type")}, nil
}

func (c *Client) JSON(ctx context.Context, path string, target any) error {
	response, err := c.Get(ctx, path)
	if err != nil {
		return err
	}
	if response.Status < 200 || response.Status >= 300 {
		return fmt.Errorf("ComfyUI HTTP %d", response.Status)
	}
	if err := json.Unmarshal(response.Body, target); err != nil {
		return fmt.Errorf("invalid ComfyUI JSON: %w", err)
	}

	return nil
}

func classify(ip net.IP) (blocked, private bool) {
	if ip == nil {
		return true, false
	}
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}

	// Link-local, metadata, unspecified, multicast and reserved ranges are
	// never reachable, even with the internal-origin opt-in.
	if ip.IsUnspecified() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() {
		return true, false
	}
	if ip[0] == 0 || ip[0] >= 224 {
		return true, false
	}
	if ip[0] == 192 && ip[1] == 0 && ip[2] == 0 {
		return true, false
	}
	if ip[0] == 198 && (ip[1] == 18 || ip[1] == 19) {
		return true, false
	}
	if ip[0] == 198 && ip[1] == 51 && ip[2] == 100 {
		return true, false
	}
	if ip[0] == 203 && ip[1] == 0 && ip[2] == 113 {
		return true, false
	}
	if ip[0] == 169 && ip[1] == 254 {
		return true, false
	}

	if ip.IsLoopback() || ip.IsPrivate() || (ip[0] == 100 && ip[1] >= 64 && ip[1] <= 127) {
		return false, true
	}

	return false, false
}

func (c *Client) SystemStats(ctx context.Context) (Response, error) {
	return c.Get(ctx, "/system_stats")
}

func (c *Client) Queue(ctx context.Context) (Response, error) {
	return c.Get(ctx, "/queue")
}

func (c *Client) ObjectInfo(ctx context.Context, class string) (Response, error) {
	return c.Get(ctx, "/object_info/"+url.PathEscape(class))
}

func (c *Client) History(ctx context.Context, promptID string) (Response, error) {
	return c.Get(ctx, "/history/"+url.PathEscape(promptID))
}

func (c *Client) Prompt(ctx context.Context, graph map[string]any) (Response, error) {
	return c.PostJSON(ctx, "/prompt", map[string]any{
		"client_id": "nulaunchpad-gateway-" + strconv.FormatInt(time.Now().UnixNano(), 36),
		"prompt":    graph,
	})
}

func (c *Client) Free(ctx context.Context) (Response, error) {
	return c.PostJSON(ctx, "/free", map[string]any{"unload_models": true, "free_memory": true})
}

func (c *Client) View(ctx context.Context, filename, subfolder, kind string) (Response, error) {
	values := url.Values{}
	values.Set("filename", filename)
	values.Set("subfolder", subfolder)
	values.Set("type", kind)

	return c.Get(ctx, "/view?"+values.Encode())
}
