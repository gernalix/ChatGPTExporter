import { afterEach, expect, it, vi } from "vitest";

const exportFromChatGptTab = vi.fn(async () => ({ terminalState: "complete", workspaces: 1, conversations: 2 }));
vi.mock("../../src/extension/content-export", () => ({ exportFromChatGptTab }));

class Element extends EventTarget {
  textContent = "";
  disabled = false;
  type = "";
  id = "";
  style = { cssText: "" };
  dataset: Record<string, string> = {};
  children: Element[] = [];
  append(...nodes: Element[]): void { this.children.push(...nodes); }
  attachShadow(): Element { return new Element(); }
  setAttribute(): void {}
}

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  exportFromChatGptTab.mockClear();
});

it("registers automatically and passes the clicked tab identity to the existing exporter", async () => {
  const elements: Element[] = [];
  const body = new Element();
  const document = Object.assign(new EventTarget(), {
    body,
    hidden: false,
    createElement: () => { const element = new Element(); elements.push(element); return element; },
  });
  const directory = { name: "archive" } as FileSystemDirectoryHandle;
  const picker = vi.fn(() => Promise.resolve(directory));
  const messages: string[] = [];
  const chrome = { runtime: { sendMessage: vi.fn(async (message: { type: string }) => {
    messages.push(message.type);
    return { ok: true, tabId: 42 };
  }) } };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { showDirectoryPicker: picker, setTimeout, clearTimeout, setInterval: vi.fn() });
  vi.stubGlobal("chrome", chrome);
  await import("../../src/extension/content-control");
  expect(messages).toContain("CHATGPT_EXPORTER_REGISTER");

  const button = elements.find((element) => element.textContent === "Start export");
  expect(button).toBeDefined();
  button!.dispatchEvent(new Event("click"));
  expect(picker).toHaveBeenCalledOnce();
  expect(messages).not.toContain("CHATGPT_EXPORTER_START");
  await vi.waitFor(() => expect(exportFromChatGptTab).toHaveBeenCalledWith(42, directory, expect.any(Function)));
  expect(messages).toContain("CHATGPT_EXPORTER_START");
  const status = elements.find((element) => element.dataset.state === "completed");
  expect(status?.textContent).toContain("Status: completed");
});

it("shows a retryable error when the background rejects Start export", async () => {
  const elements: Element[] = [];
  const document = Object.assign(new EventTarget(), {
    body: new Element(), hidden: false,
    createElement: () => { const element = new Element(); elements.push(element); return element; },
  });
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { showDirectoryPicker: () => Promise.resolve({ name: "archive" }), setTimeout, clearTimeout, setInterval: vi.fn() });
  vi.stubGlobal("chrome", { runtime: { sendMessage: vi.fn(async (message: { type: string }) => message.type === "CHATGPT_EXPORTER_START"
    ? { ok: false, error: "background unavailable" } : { ok: true, tabId: 42 }) } });
  await import("../../src/extension/content-control");
  const button = elements.find((element) => element.textContent === "Start export")!;
  button.dispatchEvent(new Event("click"));
  await vi.waitFor(() => expect(elements.find((element) => element.dataset.state === "error")?.textContent).toContain("background unavailable"));
  expect(button.disabled).toBe(false);
});
