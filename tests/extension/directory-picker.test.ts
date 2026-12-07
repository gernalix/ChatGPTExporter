import { afterEach, expect, it, vi } from "vitest";
import { openParentDirectoryPicker } from "../../src/extension/directory-picker";

afterEach(() => vi.unstubAllGlobals());

it("opens the native picker synchronously from one click, before asynchronous work", async () => {
  const handle = { name: "archive" } as FileSystemDirectoryHandle;
  const picker = vi.fn(() => Promise.resolve(handle));
  const selected = vi.fn(async () => {});
  vi.stubGlobal("window", { showDirectoryPicker: picker });
  const button = new EventTarget();
  button.addEventListener("click", () => openParentDirectoryPicker(selected, vi.fn(), vi.fn()));

  button.dispatchEvent(new Event("click"));
  expect(picker).toHaveBeenCalledOnce();
  expect(picker).toHaveBeenCalledWith({ id: "chatgpt-exporter-parent", mode: "readwrite" });
  expect(selected).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(selected).toHaveBeenCalledWith(handle));
});

it("distinguishes cancellation from picker failures", async () => {
  const cancelled = vi.fn();
  const failed = vi.fn();
  const selected = vi.fn(async () => {});
  vi.stubGlobal("window", { showDirectoryPicker: () => Promise.reject(new DOMException("cancelled", "AbortError")) });
  openParentDirectoryPicker(selected, cancelled, failed);
  await vi.waitFor(() => expect(cancelled).toHaveBeenCalledOnce());
  expect(failed).not.toHaveBeenCalled();

  vi.stubGlobal("window", { showDirectoryPicker: () => Promise.reject(new DOMException("activation required", "SecurityError")) });
  openParentDirectoryPicker(selected, cancelled, failed);
  await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
  expect(selected).not.toHaveBeenCalled();

  vi.stubGlobal("window", { showDirectoryPicker: () => { throw new DOMException("cancelled", "AbortError"); } });
  openParentDirectoryPicker(selected, cancelled, failed);
  expect(cancelled).toHaveBeenCalledTimes(2);
  expect(failed).toHaveBeenCalledOnce();
});
