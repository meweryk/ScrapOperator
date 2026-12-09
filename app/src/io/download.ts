import { isNative } from '../native/platform';
import { storageLabel, writeBase64 } from '../native/files';

export function download(data: BlobPart, name: string, type: string): Promise<void> {
  const blob = new Blob([data], { type });
  if (isNative) return saveNative(blob, name);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return Promise.resolve();
}

/** В Android-приложении файл кладётся в «Документы/ScrapOperator/Выгрузки» и открывается меню «Поделиться / Открыть в…». */
async function saveNative(blob: Blob, name: string) {
  const { Share } = await import('@capacitor/share');
  const b64 = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  const uri = await writeBase64(`Выгрузки/${name}`, b64);
  try {
    await Share.share({ title: name, url: uri, dialogTitle: `Сохранено: ${storageLabel()}/Выгрузки` });
  } catch {
    /* пользователь закрыл меню — файл уже сохранён */
  }
}

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').trim();
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
