// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import ssr from './fixtures/new/ssr-scripts.json';
import { createSsrReader, readLiteral, watchInlineScripts } from './ssr';

afterEach(() => {
  document.body.replaceChildren();
});

describe('readLiteral', () => {
  it('decodes a JS string literal without running it', () => {
    const source = 'x:"a\\"b\\\\c\\n\\t\\x3C/script>\\u00e9\\u{1F525}"';
    expect(readLiteral(source, 2)).toEqual({ value: 'a"b\\c\n\t</script>é🔥', end: source.length });
    expect(readLiteral(source + ',more', 2)?.end).toBe(source.length);
  });
  it('returns null for a literal that is not finished yet', () => {
    expect(readLiteral('"abc', 0)).toBeNull();
    expect(readLiteral('"abc\\', 0)).toBeNull();
    expect(readLiteral('abc"', 0)).toBeNull();
  });
  it('refuses broken escapes', () => {
    expect(readLiteral('"\\xZZ"', 0)).toBeNull();
    expect(readLiteral('"\\u12"', 0)).toBeNull();
  });
});

describe('createSsrReader', () => {
  it('returns the responses streamed into the page, named by their request', () => {
    const reader = createSsrReader();
    const all = ssr.scripts.flatMap((script) => reader.read(script));
    expect(all.map((r) => r.name)).toEqual(['viewerQuery', null, 'BookmarkTimeline']);
    const bookmarks = all[2]!;
    expect(bookmarks.queryId).toBe('1hf8xYyz1N1gEY-HCU0z1w');
    expect(JSON.parse(bookmarks.variables)).toMatchObject({ count: 20, cursor: null });
    expect(JSON.parse(bookmarks.responseText).data.bookmark_timeline_v2.timeline.instructions[0].entries).toHaveLength(22);
  });

  it('reports each response once, even when a script is read again', () => {
    const reader = createSsrReader();
    expect(reader.read(ssr.scripts[2]!)).toHaveLength(1);
    expect(reader.read(ssr.scripts[2]!)).toEqual([]);
  });

  it('names a response by its query id when its own request was not announced', () => {
    const reader = createSsrReader();
    reader.read('$R[1]={kind:0,requestId:0,key:"q1{}",name:"viewerQuery"}');
    const [response] = reader.read('$R[2]={kind:1,requestId:5,key:"q1{\\"a\\":1}",result:$R[3]={kind:"Result.Ok",value:"{}"}}');
    expect(response).toMatchObject({ requestId: 5, queryId: 'q1', variables: '{"a":1}', name: 'viewerQuery' });
  });

  it('names a response by what it holds as a last resort', () => {
    const reader = createSsrReader();
    const [bookmarks] = reader.read(ssr.scripts[2]!);
    expect(bookmarks!.name).toBe('BookmarkTimeline');
    const [detail] = reader.read('{kind:1,requestId:6,key:"zz{}",result:{kind:"Result.Ok",value:"{\\"data\\":{\\"threaded_conversation_with_injections_v2\\":{}}}"}}');
    expect(detail!.name).toBe('TweetDetail');
    const [unknown] = reader.read('{kind:1,requestId:7,key:"zz{}",result:{kind:"Result.Ok",value:"{\\"data\\":{\\"other\\":1}}"}}');
    expect(unknown!.name).toBeNull();
  });

  it('waits for a script that is still arriving', () => {
    const reader = createSsrReader();
    const script = ssr.scripts[2]!;
    expect(reader.read(script.slice(0, script.length / 2))).toEqual([]);
    expect(reader.read(script)).toHaveLength(1);
  });

  it('ignores scripts that are not part of the stream', () => {
    expect(createSsrReader().read('console.log("Result.Ok")')).toEqual([]);
    expect(createSsrReader().read('{kind:1,requestId:1,key:"k{}",result:{kind:"Result.Err",value:"x"}}')).toEqual([]);
  });
});

describe('watchInlineScripts', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('sees an inline script as it is added, even if it removes itself right away', async () => {
    const texts: string[] = [];
    const stop = watchInlineScripts(window as never, (text) => texts.push(text));
    const script = document.createElement('script');
    script.type = 'text/plain'; // jsdom must not run it
    script.textContent = 'a Result.Ok b';
    document.body.append(script);
    script.remove();
    await flush();
    expect(texts).toEqual(['a Result.Ok b']);
    stop();
  });

  it('reads a script again when more of its text arrives', async () => {
    const texts: string[] = [];
    const stop = watchInlineScripts(window as never, (text) => texts.push(text));
    const script = document.createElement('script');
    script.type = 'text/plain';
    document.body.append(script);
    await flush();
    script.append('first Result.Ok');
    await flush();
    (script.firstChild as Text).appendData(' second');
    await flush();
    expect(texts).toEqual(['first Result.Ok', 'first Result.Ok second']);
    stop();
  });

  it('leaves scripts with a src, and other elements, alone', async () => {
    const texts: string[] = [];
    const stop = watchInlineScripts(window as never, (text) => texts.push(text));
    const script = document.createElement('script');
    script.type = 'text/plain';
    script.src = 'https://abs.twimg.com/a.js';
    script.textContent = 'Result.Ok';
    const div = document.createElement('div');
    div.textContent = 'Result.Ok';
    document.body.append(script, div);
    await flush();
    expect(texts).toEqual([]);
    stop();
  });
});
