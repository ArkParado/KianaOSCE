export interface ExcalidrawImportDraft {
  title: string;
  blob: Blob;
}

export interface ExcalidrawImportResult {
  drafts: ExcalidrawImportDraft[];
  warnings: string[];
}

interface RawExcalidrawElement {
  id: string;
  type: string;
  isDeleted?: boolean;
  frameId?: string | null;
  name?: string | null;
  fileId?: string | null;
  [key: string]: unknown;
}

interface RawExcalidrawFile {
  id?: string;
  dataURL?: string;
  mimeType?: string;
  [key: string]: unknown;
}

export interface ParsedExcalidrawGroup {
  title: string;
  elements: RawExcalidrawElement[];
  files: Record<string, RawExcalidrawFile>;
  missingImageCount: number;
}

export interface ParsedExcalidrawSource {
  kind: 'excalidraw' | 'excalidrawlib';
  groups: ParsedExcalidrawGroup[];
  warnings: string[];
}

/**
 * Phân tích cú pháp file `.excalidraw` hoặc `.excalidrawlib` (tách riêng khỏi bước render canvas để dễ kiểm thử).
 * Luôn trả về thông báo lỗi tiếng Việt rõ ràng nếu file rỗng, sai cấu trúc hoặc thiếu ảnh.
 */
export function parseExcalidrawJson(rawText: string, fileName: string): ParsedExcalidrawSource {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`File "${fileName}" rỗng, không có dữ liệu để nhập.`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(`File "${fileName}" bị lỗi cú pháp JSON, không thể đọc.`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`File "${fileName}" không đúng định dạng Excalidraw.`);
  }

  const data = parsed as Record<string, unknown>;
  const warnings: string[] = [];

  // Trường hợp 1: .excalidrawlib
  if (
    data.type === 'excalidrawlib' ||
    Array.isArray(data.libraryItems) ||
    Array.isArray(data.library)
  ) {
    const rawFiles =
      data.files && typeof data.files === 'object'
        ? (data.files as Record<string, RawExcalidrawFile>)
        : {};

    const groups: ParsedExcalidrawGroup[] = [];

    if (Array.isArray(data.libraryItems)) {
      if (data.libraryItems.length === 0) {
        throw new Error(
          `File thư viện "${fileName}" rỗng (không có mục thư viện nào trong libraryItems).`,
        );
      }

      data.libraryItems.forEach((item, index) => {
        if (!item || typeof item !== 'object') {
          warnings.push(`Mục thư viện #${index + 1} không hợp lệ, đã bỏ qua.`);
          return;
        }
        const obj = item as { name?: string; elements?: unknown };
        const elements = Array.isArray(obj.elements)
          ? (obj.elements as RawExcalidrawElement[]).filter((el) => el && !el.isDeleted)
          : [];
        if (elements.length === 0) {
          warnings.push(`Mục thư viện #${index + 1} rỗng, đã bỏ qua.`);
          return;
        }
        const { validElements, missingCount } = filterMissingImages(elements, rawFiles);
        if (missingCount > 0) {
          warnings.push(
            `Mục thư viện #${index + 1} thiếu dữ liệu ảnh của ${missingCount} phần tử ảnh.`,
          );
        }
        if (validElements.length === 0) {
          warnings.push(
            `Mục thư viện #${index + 1} chỉ chứa ảnh bị thiếu dữ liệu, đã bỏ qua.`,
          );
          return;
        }
        groups.push({
          title: obj.name?.trim() || `Thư viện #${index + 1}`,
          elements: validElements,
          files: rawFiles,
          missingImageCount: missingCount,
        });
      });
    } else if (Array.isArray(data.library)) {
      if (data.library.length === 0) {
        throw new Error(`File thư viện "${fileName}" rỗng (không có mục nào trong library).`);
      }

      data.library.forEach((item, index) => {
        if (!Array.isArray(item)) {
          warnings.push(`Mục thư viện #${index + 1} không hợp lệ, đã bỏ qua.`);
          return;
        }
        const elements = (item as RawExcalidrawElement[]).filter((el) => el && !el.isDeleted);
        if (elements.length === 0) {
          warnings.push(`Mục thư viện #${index + 1} rỗng, đã bỏ qua.`);
          return;
        }
        const { validElements, missingCount } = filterMissingImages(elements, rawFiles);
        if (missingCount > 0) {
          warnings.push(
            `Mục thư viện #${index + 1} thiếu dữ liệu ảnh của ${missingCount} phần tử ảnh.`,
          );
        }
        if (validElements.length === 0) {
          warnings.push(
            `Mục thư viện #${index + 1} chỉ chứa ảnh bị thiếu dữ liệu, đã bỏ qua.`,
          );
          return;
        }
        groups.push({
          title: `Thư viện #${index + 1}`,
          elements: validElements,
          files: rawFiles,
          missingImageCount: missingCount,
        });
      });
    }

    if (groups.length === 0) {
      throw new Error(
        `Không tìm thấy mục thư viện hợp lệ nào để dựng hình trong "${fileName}".` +
          (warnings.length > 0 ? ` (${warnings[0]})` : ''),
      );
    }

    return { kind: 'excalidrawlib', groups, warnings };
  }

  // Trường hợp 2: .excalidraw
  if (data.type === 'excalidraw' || Array.isArray(data.elements)) {
    if (!Array.isArray(data.elements)) {
      throw new Error(`File "${fileName}" thiếu danh sách phần tử (elements).`);
    }

    const activeElements = (data.elements as RawExcalidrawElement[]).filter(
      (el) => el && typeof el === 'object' && !el.isDeleted,
    );

    if (activeElements.length === 0) {
      throw new Error(`File "${fileName}" rỗng, không có hình vẽ nào để nhập.`);
    }

    const rawFiles =
      data.files && typeof data.files === 'object'
        ? (data.files as Record<string, RawExcalidrawFile>)
        : {};

    const frames = activeElements.filter(
      (el) => el.type === 'frame' || el.type === 'magicframe',
    );
    const groups: ParsedExcalidrawGroup[] = [];

    if (frames.length > 0) {
      frames.forEach((frame, index) => {
        const children = activeElements.filter((el) => el.frameId === frame.id);
        if (children.length === 0) {
          warnings.push(
            `Frame "${frame.name || `#${index + 1}`}" không có nội dung bên trong, đã bỏ qua.`,
          );
          return;
        }
        const { validElements, missingCount } = filterMissingImages(children, rawFiles);
        if (missingCount > 0) {
          warnings.push(
            `Frame "${frame.name || `#${index + 1}`}" thiếu dữ liệu của ${missingCount} ảnh nhúng.`,
          );
        }
        if (validElements.length === 0) {
          warnings.push(
            `Frame "${frame.name || `#${index + 1}`}" chỉ chứa ảnh bị thiếu dữ liệu, đã bỏ qua.`,
          );
          return;
        }
        groups.push({
          title:
            typeof frame.name === 'string' && frame.name.trim()
              ? frame.name.trim()
              : `Frame #${index + 1}`,
          elements: validElements,
          files: rawFiles,
          missingImageCount: missingCount,
        });
      });
    } else {
      const { validElements, missingCount } = filterMissingImages(activeElements, rawFiles);
      if (missingCount > 0) {
        warnings.push(`File "${fileName}" thiếu dữ liệu của ${missingCount} ảnh nhúng.`);
      }
      if (validElements.length > 0) {
        const baseName = fileName.replace(/\.(excalidraw|json)$/i, '') || 'Trạm Excalidraw';
        groups.push({
          title: baseName,
          elements: validElements,
          files: rawFiles,
          missingImageCount: missingCount,
        });
      }
    }

    if (groups.length === 0) {
      throw new Error(
        `Không thể tạo trạm nào từ "${fileName}".` +
          (warnings.length > 0 ? ` ${warnings[0]}` : ''),
      );
    }

    return { kind: 'excalidraw', groups, warnings };
  }

  throw new Error(
    `File "${fileName}" không phải file .excalidraw hoặc .excalidrawlib hợp lệ.`,
  );
}

function filterMissingImages(
  elements: RawExcalidrawElement[],
  files: Record<string, RawExcalidrawFile>,
): { validElements: RawExcalidrawElement[]; missingCount: number } {
  let missingCount = 0;
  const validElements: RawExcalidrawElement[] = [];

  for (const el of elements) {
    if (el.type === 'image') {
      const fileId = typeof el.fileId === 'string' ? el.fileId : '';
      const fileEntry = fileId ? files[fileId] : undefined;
      if (!fileEntry || typeof fileEntry.dataURL !== 'string' || !fileEntry.dataURL.trim()) {
        missingCount += 1;
        continue;
      }
    }
    validElements.push(el);
  }

  return { validElements, missingCount };
}

/**
 * Đọc file .excalidraw hoặc .excalidrawlib và dựng từng frame / mục thư viện thành ảnh PNG Blob
 * thông qua `@excalidraw/excalidraw`.
 */
export async function importExcalidrawFile(file: File): Promise<ExcalidrawImportResult> {
  const text = await file.text();
  const parsed = parseExcalidrawJson(text, file.name);

  const excalidrawMod = await import('@excalidraw/excalidraw');
  const exportToBlob = excalidrawMod.exportToBlob;

  if (typeof exportToBlob !== 'function') {
    throw new Error('Không thể khởi tạo bộ dựng hình @excalidraw/excalidraw.');
  }

  const drafts: ExcalidrawImportDraft[] = [];
  const warnings = [...parsed.warnings];

  for (const group of parsed.groups) {
    try {
      const blob = await exportToBlob({
        elements: group.elements as never,
        appState: {
          exportBackground: true,
          viewBackgroundColor: '#ffffff',
          exportWithDarkMode: false,
        } as never,
        files: group.files as never,
        mimeType: 'image/png',
      });

      if (!blob || blob.size === 0) {
        warnings.push(`Không thể dựng ảnh cho "${group.title}", đã bỏ qua.`);
        continue;
      }

      drafts.push({
        title: group.title,
        blob,
      });
    } catch {
      warnings.push(`Lỗi khi dựng hình "${group.title}", đã bỏ qua.`);
    }
  }

  if (drafts.length === 0) {
    throw new Error(
      `Không dựng được ảnh nào từ "${file.name}".` +
        (warnings.length > 0 ? ` Chi tiết: ${warnings[0]}` : ''),
    );
  }

  return { drafts, warnings };
}
