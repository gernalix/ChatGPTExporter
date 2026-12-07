export function openParentDirectoryPicker(
  onSelected: (handle: FileSystemDirectoryHandle) => Promise<void>,
  onCancelled: () => void,
  onError: (error: unknown) => void,
): void {
  // The picker must start in the click handler's transient user activation.
  let selection: Promise<FileSystemDirectoryHandle>;
  try {
    selection = window.showDirectoryPicker({ id: "chatgpt-exporter-parent", mode: "readwrite" });
  } catch (error) {
    reportPickerError(error, onCancelled, onError);
    return;
  }
  void selection.then(onSelected).catch((error: unknown) => reportPickerError(error, onCancelled, onError));
}

function reportPickerError(error: unknown, onCancelled: () => void, onError: (error: unknown) => void): void {
  if (error instanceof DOMException && error.name === "AbortError") onCancelled();
  else onError(error);
}
