interface AvatarProps {
  url?: string | null;
  name: string;
  size?: number;
}

const assetOrigin = new URL(import.meta.env.VITE_API_URL || '/api', window.location.origin).origin;

export default function Avatar({ url, name, size = 40 }: AvatarProps) {
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  if (url) {
    return (
      <img
        src={new URL(url, assetOrigin).href}
        alt={name}
        className="rounded-full border border-border object-cover shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }

  const fontSize = Math.max(size * 0.32, 10);

  return (
    <div
      className="flex items-center justify-center rounded-full bg-accent shrink-0"
      style={{ width: size, height: size, fontSize }}
    >
      <span className="font-bold text-white">{initials}</span>
    </div>
  );
}
