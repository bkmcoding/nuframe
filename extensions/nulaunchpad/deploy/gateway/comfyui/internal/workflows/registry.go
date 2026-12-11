// Package workflows owns the server-side templates and their typed inputs.
// Clients never send a ComfyUI graph, node class, or file name.
package workflows

import (
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"strings"
)

var (
	ErrUnknownTemplate = errors.New("unknown workflow template")
	ErrInvalidInput    = errors.New("invalid workflow input")
)

type Field struct {
	Type      string
	Required  bool
	Min       float64
	Max       float64
	MaxLength int
	Step      int
	Enum      []string
	Default   any
}

type Template struct {
	ID     string
	Title  string
	Fields map[string]Field
	Build  func(map[string]any, string) (map[string]any, error)
}

type Registry struct {
	templates map[string]Template
	order     []string
}

func NewRegistry(checkpoint string) *Registry {
	image := Template{
		ID:    "image.generate",
		Title: "Image generation",
		Fields: map[string]Field{
			"prompt":          {Type: "string", Required: true, MaxLength: 2000},
			"negative_prompt": {Type: "string", MaxLength: 2000, Default: ""},
			"width":           {Type: "int", Min: 64, Max: 2048, Step: 8, Default: float64(1024)},
			"height":          {Type: "int", Min: 64, Max: 2048, Step: 8, Default: float64(1024)},
			"steps":           {Type: "int", Min: 1, Max: 50, Default: float64(20)},
			"cfg":             {Type: "number", Min: 1, Max: 20, Default: float64(7)},
			"seed":            {Type: "int", Min: 0, Max: 9007199254740991, Default: nil},
			"batch_size":      {Type: "int", Min: 1, Max: 4, Default: float64(1)},
		},
		Build: func(inputs map[string]any, checkpoint string) (map[string]any, error) {
			return imageGraph(inputs, checkpoint), nil
		},
	}

	return &Registry{
		templates: map[string]Template{image.ID: image},
		order:     []string{image.ID},
	}
}

func (r *Registry) Get(id string) (Template, error) {
	template, ok := r.templates[id]
	if !ok {
		return Template{}, ErrUnknownTemplate
	}

	return template, nil
}

func (r *Registry) IDs() []string { return append([]string(nil), r.order...) }

func (r *Registry) Validate(id string, raw map[string]any) (map[string]any, Template, error) {
	template, err := r.Get(id)
	if err != nil {
		return nil, Template{}, err
	}
	if raw == nil {
		raw = map[string]any{}
	}

	for name := range raw {
		if _, ok := template.Fields[name]; !ok {
			return nil, Template{}, fmt.Errorf("%w: unknown field %q", ErrInvalidInput, name)
		}
	}

	validated := map[string]any{}
	for name, field := range template.Fields {
		value, present := raw[name]
		if !present {
			if field.Required {
				return nil, Template{}, fmt.Errorf("%w: %s is required", ErrInvalidInput, name)
			}
			if field.Default != nil {
				validated[name] = field.Default
			}
			continue
		}

		clean, err := validateField(name, field, value)
		if err != nil {
			return nil, Template{}, err
		}
		validated[name] = clean
	}

	if seed, ok := validated["seed"]; !ok || seed == nil {
		validated["seed"] = float64(randomSeed())
	}

	return validated, template, nil
}

func validateField(name string, field Field, value any) (any, error) {
	switch field.Type {
	case "string":
		text, ok := value.(string)
		if !ok {
			return nil, fmt.Errorf("%w: %s must be a string", ErrInvalidInput, name)
		}
		text = strings.TrimSpace(text)
		if field.Required && text == "" {
			return nil, fmt.Errorf("%w: %s must not be empty", ErrInvalidInput, name)
		}
		if field.MaxLength > 0 && len([]rune(text)) > field.MaxLength {
			return nil, fmt.Errorf("%w: %s is longer than %d characters", ErrInvalidInput, name, field.MaxLength)
		}
		if strings.ContainsRune(text, 0) {
			return nil, fmt.Errorf("%w: %s contains a NUL character", ErrInvalidInput, name)
		}

		return text, nil
	case "int", "number":
		number, ok := asFloat(value)
		if !ok || math.IsNaN(number) || math.IsInf(number, 0) {
			return nil, fmt.Errorf("%w: %s must be a number", ErrInvalidInput, name)
		}
		if field.Type == "int" && math.Trunc(number) != number {
			return nil, fmt.Errorf("%w: %s must be a whole number", ErrInvalidInput, name)
		}
		if number < field.Min || number > field.Max {
			return nil, fmt.Errorf("%w: %s is out of range", ErrInvalidInput, name)
		}
		if field.Step > 0 && math.Mod(number, float64(field.Step)) != 0 {
			return nil, fmt.Errorf("%w: %s must be a multiple of %d", ErrInvalidInput, name, field.Step)
		}

		return number, nil
	default:
		return nil, fmt.Errorf("%w: unsupported field type", ErrInvalidInput)
	}
}

func asFloat(value any) (float64, bool) {
	switch typed := value.(type) {
	case float64:
		return typed, true
	case float32:
		return float64(typed), true
	case int:
		return float64(typed), true
	case int64:
		return float64(typed), true
	case int32:
		return float64(typed), true
	default:
		return 0, false
	}
}

func randomSeed() uint64 {
	var bytes [8]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return 1
	}

	return binary.BigEndian.Uint64(bytes[:]) & (1<<53 - 1)
}

func imageGraph(inputs map[string]any, checkpoint string) map[string]any {
	prompt := stringValue(inputs["prompt"])
	negative := stringValue(inputs["negative_prompt"])
	width := numberValue(inputs["width"])
	height := numberValue(inputs["height"])
	steps := numberValue(inputs["steps"])
	cfg := numberValue(inputs["cfg"])
	seed := numberValue(inputs["seed"])
	batch := numberValue(inputs["batch_size"])

	return map[string]any{
		"1": map[string]any{
			"class_type": "CheckpointLoaderSimple",
			"inputs":     map[string]any{"ckpt_name": checkpoint},
		},
		"2": map[string]any{
			"class_type": "CLIPTextEncode",
			"inputs":     map[string]any{"clip": []any{"1", 1}, "text": prompt},
		},
		"3": map[string]any{
			"class_type": "CLIPTextEncode",
			"inputs":     map[string]any{"clip": []any{"1", 1}, "text": negative},
		},
		"4": map[string]any{
			"class_type": "EmptyLatentImage",
			"inputs":     map[string]any{"batch_size": batch, "height": height, "width": width},
		},
		"5": map[string]any{
			"class_type": "KSampler",
			"inputs": map[string]any{
				"cfg": cfg, "denoise": 1, "latent_image": []any{"4", 0},
				"model": []any{"1", 0}, "negative": []any{"3", 0}, "positive": []any{"2", 0},
				"sampler_name": "euler", "scheduler": "normal", "seed": seed, "steps": steps,
			},
		},
		"6": map[string]any{
			"class_type": "VAEDecode",
			"inputs":     map[string]any{"samples": []any{"5", 0}, "vae": []any{"1", 2}},
		},
		"7": map[string]any{
			"class_type": "SaveImage",
			"inputs":     map[string]any{"filename_prefix": "nulaunchpad_gateway", "images": []any{"6", 0}},
		},
	}
}

func stringValue(value any) string {
	text, _ := value.(string)
	return text
}

func numberValue(value any) float64 {
	number, _ := asFloat(value)
	return number
}
