import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

/**
 * Файловое хранилище Android-приложения: папка «Документы/ScrapOperator» во внутренней памяти телефона.
 * Если запись в общие «Документы» запрещена (редкие прошивки), используется личная папка приложения.
 */
export const ROOT = 'ScrapOperator';
let dir: Directory = Directory.Documents;
let checked = false;

export async function fsDir(): Promise<Directory> {
  if (checked) return dir;
  checked = true;
  try {
    await Filesystem.requestPermissions().catch(() => undefined);
    await Filesystem.mkdir({ path: ROOT, directory: Directory.Documents, recursive: true }).catch((e) => {
      if (!/exist/i.test(String(e?.message ?? e))) throw e;
    });
    await Filesystem.writeFile({ path: `${ROOT}/.probe`, data: 'ok', directory: Directory.Documents, encoding: Encoding.UTF8 });
    dir = Directory.Documents;
  } catch {
    dir = Directory.Data;
    await Filesystem.mkdir({ path: ROOT, directory: dir, recursive: true }).catch(() => undefined);
  }
  return dir;
}

export const storageLabel = () => (dir === Directory.Documents ? 'Документы/ScrapOperator' : 'память приложения/ScrapOperator');

export async function writeText(path: string, text: string) {
  const d = await fsDir();
  await Filesystem.writeFile({ path: `${ROOT}/${path}`, data: text, directory: d, encoding: Encoding.UTF8, recursive: true });
}

export async function readText(path: string): Promise<string | null> {
  const d = await fsDir();
  try {
    const r = await Filesystem.readFile({ path: `${ROOT}/${path}`, directory: d, encoding: Encoding.UTF8 });
    return typeof r.data === 'string' ? r.data : await r.data.text();
  } catch {
    return null;
  }
}

/** base64 без префикса data: */
export async function writeBase64(path: string, b64: string) {
  const d = await fsDir();
  await Filesystem.writeFile({ path: `${ROOT}/${path}`, data: b64, directory: d, recursive: true });
  return (await Filesystem.getUri({ path: `${ROOT}/${path}`, directory: d })).uri;
}

export async function list(path: string): Promise<string[]> {
  const d = await fsDir();
  try {
    return (await Filesystem.readdir({ path: `${ROOT}/${path}`, directory: d })).files.map((f) => f.name);
  } catch {
    return [];
  }
}

export async function exists(path: string) {
  const d = await fsDir();
  try {
    await Filesystem.stat({ path: `${ROOT}/${path}`, directory: d });
    return true;
  } catch {
    return false;
  }
}

export async function del(path: string) {
  const d = await fsDir();
  await Filesystem.deleteFile({ path: `${ROOT}/${path}`, directory: d }).catch(() => undefined);
}

export async function rename(from: string, to: string) {
  const d = await fsDir();
  await Filesystem.rename({ from: `${ROOT}/${from}`, to: `${ROOT}/${to}`, directory: d, toDirectory: d });
}
