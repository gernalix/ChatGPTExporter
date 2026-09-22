import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.resetModules(); vi.unstubAllGlobals(); });

it("registers a ChatGPT content script and derives Start export tabId from sender.tab", async () => {
  let listener: ((message: unknown, sender: chrome.runtime.MessageSender, respond: (value: unknown) => void) => boolean) | undefined;
  const chromeMock = {
    runtime: { id: "exporter-id", getURL: () => "chrome-extension://exporter-id/", onMessage: { addListener: (fn: typeof listener) => { listener = fn; } } },
    action: { onClicked: { addListener: vi.fn() } },
    tabs: { onRemoved: { addListener: vi.fn() }, create: vi.fn(), query: vi.fn(), sendMessage: vi.fn() },
  };
  vi.stubGlobal("chrome", chromeMock);
  await import("../../src/extension/service-worker");
  const sender = { id: "exporter-id", url: "https://chatgpt.com/", tab: { id: 73 } } as chrome.runtime.MessageSender;
  const registered = vi.fn();
  expect(listener?.({ type: "CHATGPT_EXPORTER_REGISTER" }, sender, registered)).toBe(false);
  expect(registered).toHaveBeenCalledWith({ ok: true, tabId: 73 });
  const started = vi.fn();
  expect(listener?.({ type: "CHATGPT_EXPORTER_START" }, sender, started)).toBe(false);
  expect(started).toHaveBeenCalledWith({ ok: true, tabId: 73 });
  expect(chromeMock.tabs.query).not.toHaveBeenCalled();

  chromeMock.tabs.sendMessage.mockResolvedValue({ ok: true, requestId: "request-1", protocolVersion: 1 });
  const apiRequest = {
    requestId: "request-1", protocolVersion: 1, operation: "session_probe", parameters: {}, workspaceId: null, timeoutMs: 30_000,
  };
  const apiReply = vi.fn();
  expect(listener?.({ type: "CHATGPT_EXPORTER_API_REQUEST", tabId: 73, request: apiRequest }, sender, apiReply)).toBe(true);
  await vi.waitFor(() => expect(chromeMock.tabs.sendMessage).toHaveBeenCalledWith(73, { type: "CHATGPT_EXPORTER_PAGE_REQUEST", request: apiRequest }));
  expect(listener?.({ type: "CHATGPT_EXPORTER_API_REQUEST", tabId: 74, request: apiRequest }, sender, vi.fn())).toBe(false);
});
