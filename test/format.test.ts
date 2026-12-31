import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adfToText, textToAdf } from '../src/format/adf.ts';
import { textToStorage } from '../src/format/storage.ts';

const text = (value: string) => ({ type: 'text', text: value });

test('[R1] a block that we do not know still gives its text', () => {
  const panel = {
    type: 'newKindOfPanel',
    content: [{ type: 'paragraph', content: [text('Do not deploy on Friday')] }]
  };

  assert.equal(adfToText({ type: 'doc', content: [panel] }), 'Do not deploy on Friday');
});

test('[R1] a list inside a list keeps its order and its level', () => {
  const inner = { type: 'bulletList', content: [{ type: 'listItem', content: [text('blue')] }] };
  const items = [
    { type: 'listItem', content: [{ type: 'paragraph', content: [text('Pick a colour')] }, inner] },
    { type: 'listItem', content: [text('Pay')] }
  ];

  const result = adfToText({ type: 'doc', content: [{ type: 'orderedList', attrs: { order: 3 }, content: items }] });

  assert.equal(result, '3. Pick a colour\n  - blue\n4. Pay');
});

test('[R6] text that goes to Jira and back stays the same', () => {
  const comment = 'RESULT: PASS\nTester: Ada\n\n1. Open the cart\n2. Pay <b>now</b> & here\n\n- Chrome\n- Firefox';

  assert.equal(adfToText(textToAdf(comment)), comment);
});

test('[R6] text for Confluence cannot break the page or add its own markup', () => {
  assert.equal(
    textToStorage('3 < 4 & "yes"\nnext line\r\n\r\n<script>alert(1)</script>'),
    '<p>3 &lt; 4 &amp; &quot;yes&quot;<br/>next line</p><p>&lt;script&gt;alert(1)&lt;/script&gt;</p>'
  );
});
