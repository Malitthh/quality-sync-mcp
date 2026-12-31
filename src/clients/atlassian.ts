import type { AtlassianSettings } from '../config.ts';
import type { Connection } from './http.ts';

/** Jira and Confluence share one site and one login. Only the path of the API differs. */
export const atlassianConnection = (settings: () => AtlassianSettings, apiPath: string) => (): Connection => {
  const { baseUrl, email, token } = settings();
  const login = Buffer.from(`${email}:${token}`).toString('base64');
  return { baseUrl: baseUrl + apiPath, headers: { authorization: `Basic ${login}` } };
};
