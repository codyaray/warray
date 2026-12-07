// Read and update KEY=value lines of an env file without disturbing the rest.
export function envValue(text: string, key: string): string | undefined {
  const line = text.split("\n").find((l) => l.startsWith(`${key}=`));
  return line?.slice(key.length + 1).trim() || undefined;
}

export function withEnv(text: string, values: Record<string, string>): string {
  const lines = text.replace(/\n+$/, "").split("\n").filter((l, i, all) => l !== "" || all.length > 1);
  for (const [key, value] of Object.entries(values)) {
    const at = lines.findIndex((l) => l.startsWith(`${key}=`));
    if (at === -1) lines.push(`${key}=${value}`);
    else lines[at] = `${key}=${value}`;
  }
  return `${lines.join("\n")}\n`;
}
