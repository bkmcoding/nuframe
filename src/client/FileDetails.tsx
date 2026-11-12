import type { ComponentPartProps, ReplacementProps } from '@pterodactyl/sdk';

function FileName({ model }: ComponentPartProps<'server.files.details'>) {
  return (
    <div className="flex-1 truncate font-medium text-foreground transition-colors hover:text-primary">
      {model.name}
    </div>
  );
}

export default function FileDetails({ Default }: ReplacementProps<'server.files.details'>) {
  return <Default parts={{ name: FileName }} className="nf-file-details" />;
}
