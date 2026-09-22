// Runtime shape adapted from GrokExporter commit 85922d6; requests are operation descriptors, never URLs or headers.
import { validateOperation } from "../chatgpt/endpoints";
import { failureResponse, type ApiRequest, type ApiResponse, type FindTabResult, parseApiRequest, requestId } from "./protocol";

const chatGptTabs = new Map<number, number>();
chrome.tabs.onRemoved.addListener((tabId) => chatGptTabs.delete(tabId));

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const extensionPage = sender.url?.startsWith(chrome.runtime.getURL("")) === true;
  const chatGptTab = /^https:\/\/chatgpt\.com(?:\/|$)/.test(sender.url ?? "") && sender.tab?.id !== undefined;
  const request = message as { type?: string; tabId?: unknown; request?: unknown } | undefined;
  if (chatGptTab && (request?.type === "CHATGPT_EXPORTER_REGISTER" || request?.type === "CHATGPT_EXPORTER_START")) {
    const tabId = sender.tab!.id!;
    chatGptTabs.set(tabId, Date.now());
    sendResponse({ ok: true, tabId });
    return false;
  }
  if (request?.type === "CHATGPT_EXPORTER_FIND_TAB" && extensionPage) {
    void findChatGptTab().then(sendResponse);
    return true;
  }
  if (request?.type === "CHATGPT_EXPORTER_API_REQUEST" && (extensionPage || chatGptTab)) {
    const tabId = chatGptTab ? sender.tab!.id : request.tabId;
    if (chatGptTab && request.tabId !== undefined && request.tabId !== tabId) {
      sendResponse(failureResponse(requestId(request.request), "INVALID_BRIDGE_REQUEST", "Tab identity does not match the sender."));
      return false;
    }
    void forwardApiRequest(tabId, request.request).then(sendResponse);
    return true;
  }
  return false;
});

async function findChatGptTab(): Promise<FindTabResult> {
  const tabs = await chrome.tabs.query({ url: ["https://chatgpt.com/*"] });
  const tab = tabs.filter((candidate) => candidate.id !== undefined)
    .sort((left, right) => Number(right.active) - Number(left.active)
      || (chatGptTabs.get(right.id!) ?? 0) - (chatGptTabs.get(left.id!) ?? 0))[0];
  if (tab?.id === undefined) return { ok: false, error: "Open and sign in to chatgpt.com, then try again." };
  return { ok: true, tabId: tab.id, ...(tab.title === undefined ? {} : { title: tab.title }) };
}

async function forwardApiRequest(tabId: unknown, value: unknown): Promise<ApiResponse> {
  let request: ApiRequest;
  try {
    request = parseApiRequest(value);
    validateOperation(request);
    if (!Number.isInteger(tabId)) throw new Error("tabId is invalid");
  } catch (error) {
    return failureResponse(requestId(value), "INVALID_BRIDGE_REQUEST", validationFailureMessage(error));
  }
  try {
    return await withTimeout(chrome.tabs.sendMessage(tabId as number, {
      type: "CHATGPT_EXPORTER_PAGE_REQUEST",
      request,
    }) as Promise<ApiResponse>, request.timeoutMs + 10_000);
  } catch {
    return failureResponse(request.requestId, "CHATGPT_TAB_UNREACHABLE", "Could not reach the ChatGPT tab. Reload chatgpt.com and try again.", {
      retryable: true,
    });
  }
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("ChatGPT tab response timed out")), milliseconds);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

function validationFailureMessage(error: unknown): string {
  if (!(error instanceof Error)) return "Request failed extension validation (unknown error).";
  const reason = error.message.replace(/[^A-Za-z0-9 .,():_-]/g, "?").slice(0, 160);
  return `Request failed extension validation (${error.name}: ${reason || "no detail"}).`;
}
