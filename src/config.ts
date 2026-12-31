/**
 * Reads the settings from the environment. Each service asks for its own settings on first use,
 * so Jira works for someone who has no QMetry key.
 */

export interface AtlassianSettings {
  readonly baseUrl: string;
  readonly email: string;
  readonly token: string;
}

export interface QMetrySettings {
  readonly baseUrl: string;
  readonly apiKey: string;
}

type Environment = Readonly<Record<string, string | undefined>>;

const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1'];

const required = (env: Environment, names: readonly string[]): string[] => {
  const missing = names.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(', ')}. Copy .env.example to .env, fill them in and restart.`);
  }
  return names.map((name) => String(env[name]).trim());
};

/** Keys travel with every request, so plain http is only fine on this computer. */
const safeAddress = (name: string, value: string): string => {
  if (!URL.canParse(value)) throw new Error(`${name} is not a web address. Example: https://your-site.atlassian.net`);

  const { protocol, hostname, origin } = new URL(value);
  const isSafe = protocol === 'https:' || (protocol === 'http:' && LOCAL_HOSTS.includes(hostname));
  if (!isSafe) throw new Error(`${name} must start with https://, because your key is sent to this address.`);
  return origin;
};

export const readAtlassianSettings = (env: Environment): AtlassianSettings => {
  const [baseUrl, email, token] = required(env, ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN']) as [
    string,
    string,
    string
  ];
  return { baseUrl: safeAddress('JIRA_BASE_URL', baseUrl), email, token };
};

export const readQMetrySettings = (env: Environment): QMetrySettings => {
  const [baseUrl, apiKey] = required(env, ['QMETRY_BASE_URL', 'QMETRY_API_KEY']) as [string, string];
  return { baseUrl: safeAddress('QMETRY_BASE_URL', baseUrl), apiKey };
};

/** Fails on anything but true or false: a typing mistake must not switch the protection off. */
export const readDryRun = (env: Environment): boolean => {
  const value = env.DRY_RUN?.trim().toLowerCase() || 'false';
  if (value !== 'true' && value !== 'false') throw new Error('DRY_RUN must be true or false.');
  return value === 'true';
};
