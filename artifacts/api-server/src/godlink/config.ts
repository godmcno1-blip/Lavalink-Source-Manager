function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} environment variable is required but was not provided.`);
  }
  return value;
}

export const config = {
  password: requireEnv("GODLINK_PASSWORD"),
  db: {
    host: requireEnv("DB_HOST"),
    port: Number(process.env["DB_PORT"] ?? "3306"),
    database: requireEnv("DB_NAME"),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
  },
  resumeDefaultTimeoutSeconds: 60,
  frameIntervalMs: 20,
};
