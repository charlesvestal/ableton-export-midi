import { describe, expect, it } from "vitest";
import { escapeHtml, exportSummary, messageHtml, showMessage } from "../src/dialog.js";
import type { ExportModel } from "../src/model.js";

describe("escapeHtml", () => {
  it("escapes &, <, > and quotes", () => {
    expect(escapeHtml(`<a href="x">&</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  });
});

describe("messageHtml", () => {
  const html = messageHtml("Export <MIDI>", ["one & two", "<b>three</b>"]);
  it("escapes the title and lines", () => {
    expect(html).toContain("Export &lt;MIDI&gt;");
    expect(html).toContain("<p>one &amp; two</p>");
    expect(html).toContain("<p>&lt;b&gt;three&lt;/b&gt;</p>");
  });
  it("closes through the host message handler on both platforms", () => {
    expect(html).toContain("close_and_send");
    expect(html).toContain("window.webkit");
    expect(html).toContain("window.chrome");
  });  it("has only an OK button by default", () => {
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(">OK</button>");
  });
  it("adds extra buttons before OK, each sending its value", () => {
    const withReveal = messageHtml("T", ["x"], [{ label: "Reveal in Finder", value: "reveal" }]);
    expect(withReveal.indexOf("Reveal in Finder")).toBeLessThan(withReveal.indexOf(">OK<"));
    expect(withReveal).toContain(`data-value="reveal"`);
    expect(withReveal).toContain(`data-value="ok"`);
  });
  it("contains no single quotes", () => {
    expect(messageHtml("It's", ["Don't"], [{ label: "Reveal's", value: "reveal" }])).not.toContain("'");
  });
});

describe("exportSummary", () => {
  const note = { pitch: 60, start: 0, duration: 1, velocity: 100, releaseVelocity: 64 };
  const base: ExportModel = {
    name: "x",
    tempo: 120,
    timeSignature: { numerator: 4, denominator: 4 },
    key: null,
    markers: [{ time: 0, name: "A" }],
    tracks: [{ name: "a", notes: [note] }],
  };
  it("uses singular words for 1", () => {
    expect(exportSummary(base, "/tmp/x.mid")).toEqual([
      "Exported 1 track, 1 note, 1 marker",
      "Saved to /tmp/x.mid",
      "Tempo changes, automation and CC are not included.",
    ]);
  });
  it("uses plural words and thousands separators", () => {
    const many: ExportModel = {
      ...base,
      markers: [],
      tracks: [
        { name: "a", notes: Array(1200).fill(note) },
        { name: "b", notes: [] },
      ],
    };
    expect(exportSummary(many, "/tmp/x.mid")[0]).toBe("Exported 2 tracks, 1,200 notes, 0 markers");
  });
  it("can count clips instead of tracks", () => {
    expect(exportSummary(base, "/tmp/Export", 1, "clip")[0]).toBe("Exported 1 clip, 1 note, 1 marker");
  });
  it("says how many files were saved for separate files", () => {
    expect(exportSummary(base, "/tmp/Export", 2)[1]).toBe("Saved 2 files to /tmp/Export");
    expect(exportSummary(base, "/tmp/Export", 1)[1]).toBe("Saved 1 file to /tmp/Export");
  });
});

describe("showMessage", () => {
  it("opens a data: URL in the modal dialog", async () => {
    const calls: [string, number, number][] = [];
    await showMessage(
      {
        showModalDialog: async (url, width, height) => {
          calls.push([url, width, height]);
          return "ok";
        },
      },
      "Title",
      ["Line"],
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][0].startsWith("data:text/html,")).toBe(true);
    expect(decodeURIComponent(calls[0][0].slice("data:text/html,".length))).toContain("<p>Line</p>");
    expect(calls[0][0]).not.toMatch(/['()]/);
  });

  it("returns what the dialog sent back", async () => {
    const ui = { showModalDialog: async () => "reveal" };
    expect(await showMessage(ui, "T", ["x"], [{ label: "Reveal", value: "reveal" }])).toBe("reveal");
  });
});
