/**
 * The elements of an XML file as the art and trigger files under Maps and media use them: each element's name, its
 * attributes and its own text, in file order. Comments, processing instructions and declarations are skipped, a
 * CDATA section is text, either quote and any legal spacing is read, and character references are decoded once.
 *
 * Not a validating parser: the Maps and media page refuses a file the browser's own parser cannot read, so this stops
 * at the first thing that is not XML. Browser-safe, and the same in the app, the main process and the tests.
 */

interface XmlElement {
  name: string;
  attributes: [name: string, value: string][];
  /** The element's own text (not its children's), as written. */
  text: string;
}

const NAMED: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name]! : all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

export function xmlElements(xml: string): XmlElement[] {
  const out: XmlElement[] = [];
  const open: XmlElement[] = [];
  const start = /<([^\s<>/=!?"']+)/y;
  const attribute = /\s*([^\s<>/="']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/y;
  const close = /\s*(\/?)>/y;
  const addText = (text: string) => { const e = open.at(-1); if (e) e.text += text; };
  /** Just past `end`, looked for from `from`, or the file's end. */
  const past = (end: string, from: number) => { const at = xml.indexOf(end, from); return at < 0 ? xml.length : at + end.length; };
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) addText(decode(xml.slice(i, lt)));
    if (xml.startsWith('<!--', lt)) i = past('-->', lt + 4);
    else if (xml.startsWith('<![CDATA[', lt)) {
      i = past(']]>', lt + 9);
      addText(xml.slice(lt + 9, xml.endsWith(']]>', i) ? i - 3 : i));
    } else if (xml.startsWith('<?', lt)) i = past('?>', lt + 2);
    else if (xml.startsWith('<!', lt)) i = past('>', lt + 2);
    else if (xml.startsWith('</', lt)) {
      open.pop();
      i = past('>', lt + 2);
    } else {
      start.lastIndex = lt;
      const tag = start.exec(xml);
      if (!tag) break;
      const element: XmlElement = { name: tag[1]!, attributes: [], text: '' };
      let at = start.lastIndex;
      for (;;) {
        attribute.lastIndex = at;
        const a = attribute.exec(xml);
        if (!a) break;
        element.attributes.push([a[1]!, decode(a[2] ?? a[3] ?? '')]);
        at = attribute.lastIndex;
      }
      close.lastIndex = at;
      const end = close.exec(xml);
      if (!end) break;
      out.push(element);
      if (!end[1]) open.push(element);
      i = close.lastIndex;
    }
  }
  return out;
}
