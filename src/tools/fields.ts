/** Input rules that more than one tool needs. */
import * as z from 'zod';

const PROJECT = '[A-Z][A-Z0-9_]+';

const keyLike = (pattern: string, example: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(new RegExp(`^${pattern}$`), `This must look like ${example}`)
    .describe(`For example ${example}`);

export const projectKey = keyLike(PROJECT, 'SHOP');
export const ticketKey = keyLike(`${PROJECT}-\\d+`, 'SHOP-1');
export const testCaseKey = keyLike(`${PROJECT}-TC-\\d+`, 'SHOP-TC-1');
export const cycleKey = keyLike(`${PROJECT}-TR-\\d+`, 'SHOP-TR-1');
export const planKey = keyLike(`${PROJECT}-TP-\\d+`, 'SHOP-TP-1');

export const text = (description: string) => z.string().trim().min(1, 'This must not be empty').describe(description);

/** Jira refuses a summary that has more than one line or more than 255 characters. */
export const summary = (description: string) =>
  text(description)
    .max(255, 'At most 255 characters')
    .regex(/^[^\r\n]*$/, 'One line only');

/** "SHOP-TC-1" belongs to project "SHOP". */
export const projectOf = (key: string): string => key.slice(0, key.indexOf('-'));
