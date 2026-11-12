import type { ReplacementProps } from '@pterodactyl/sdk';

export default function ServerCard({ Default }: ReplacementProps<'dashboard.serverCard'>) {
  return (
    <Default className="nf-server-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg" />
  );
}
