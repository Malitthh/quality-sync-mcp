/**
 * Jira stores rich text as a tree, the "Atlassian Document Format" (ADF).
 * Here we turn the whole tree into readable text, and plain text into a valid tree.
 */

export interface AdfNode {
  readonly type: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly AdfNode[];
  readonly version?: number;
}

type Reader = (node: AdfNode) => string;

const attribute = (node: AdfNode, name: string): string => String(node.attrs?.[name] ?? '');
const inline: Reader = (node) => (node.content ?? []).map(read).join('');
const lines: Reader = (node) => (node.content ?? []).map(read).join('\n');
const blocks: Reader = (node) =>
  (node.content ?? [])
    .map(read)
    .filter((text) => text !== '')
    .join('\n\n');

const list =
  (marker: (index: number) => string): Reader =>
  (node) =>
    (node.content ?? []).map((item, index) => marker(index) + read(item).replaceAll('\n', '\n  ')).join('\n');

const READERS: Readonly<Record<string, Reader>> = {
  doc: blocks,
  text: (node) => node.text ?? '',
  hardBreak: () => '\n',
  paragraph: inline,
  heading: (node) => `${'#'.repeat(Number(attribute(node, 'level')) || 1)} ${inline(node)}`,
  bulletList: list(() => '- '),
  orderedList: (node) => list((index) => `${(Number(attribute(node, 'order')) || 1) + index}. `)(node),
  listItem: lines,
  codeBlock: (node) => `\`\`\`${attribute(node, 'language')}\n${inline(node)}\n\`\`\``,
  table: lines,
  tableRow: (node) => `| ${(node.content ?? []).map(read).join(' | ')} |`,
  mention: (node) => attribute(node, 'text'),
  emoji: (node) => attribute(node, 'text') || attribute(node, 'shortName'),
  status: (node) => attribute(node, 'text'),
  inlineCard: (node) => attribute(node, 'url'),
  media: () => '[attachment]'
};

/** An unknown kind of node still gives its text, so nothing is lost without a sign. */
function read(node: AdfNode): string {
  return (READERS[node.type] ?? lines)(node);
}

export const adfToText = (document: AdfNode | null | undefined): string => (document ? read(document).trim() : '');

const words = (text: string): AdfNode[] =>
  text.split('\n').flatMap((line, index) => {
    const parts: AdfNode[] = index > 0 ? [{ type: 'hardBreak' }] : [];
    return line === '' ? parts : [...parts, { type: 'text', text: line }];
  });

export const paragraph = (text: string): AdfNode => ({ type: 'paragraph', content: words(text) });

export const heading = (text: string): AdfNode => ({ type: 'heading', attrs: { level: 3 }, content: words(text) });

const listOf = (type: 'bulletList' | 'orderedList', items: readonly string[]): AdfNode => ({
  type,
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] }))
});

export const numberedList = (items: readonly string[]): AdfNode => listOf('orderedList', items);

export const adfDocument = (content: readonly AdfNode[]): AdfNode => ({ type: 'doc', version: 1, content });

const NUMBERED = /^\d+\. /;
const BULLET = /^[-*] /;

const toBlock = (text: string): AdfNode => {
  const rows = text.split('\n');
  if (rows.every((row) => NUMBERED.test(row))) return numberedList(rows.map((row) => row.replace(NUMBERED, '')));
  if (rows.every((row) => BULLET.test(row))) {
    return listOf(
      'bulletList',
      rows.map((row) => row.replace(BULLET, ''))
    );
  }
  return paragraph(text);
};

/** An empty line starts a new block. Lines that start with "1. " or "- " become a real list. */
export const textToAdf = (text: string): AdfNode =>
  adfDocument(
    text
      .replaceAll('\r\n', '\n')
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter((block) => block !== '')
      .map(toBlock)
  );
