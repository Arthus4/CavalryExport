import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isAbsolute, join } from 'node:path';

// Windows' documented filesystem namespace instance, not a virtual disk or driver.
// https://learn.microsoft.com/windows/win32/shell/integrate-cloud-storage
const id = '{8DF34BBE-1AD2-4F4B-A7F2-9694C1D07C52}';
const clsid = 'HKCU\\Software\\Classes\\CLSID\\' + id;
const namespace =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Desktop\\NameSpace\\' + id;
const hidden =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\HideDesktopIcons\\NewStartPanel';
const exec = promisify(execFile);
const run = (args) =>
  exec(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), args, {
    windowsHide: true,
    shell: false,
    timeout: 15000,
  });

export function explorerEntries(folder, executable) {
  if (
    !isAbsolute(folder) ||
    !isAbsolute(executable) ||
    [...(folder + executable)].some(
      (character) => character === '"' || character.charCodeAt(0) < 32,
    )
  )
    throw Error('Invalid Explorer folder.');
  return [
    [clsid, '', 'REG_SZ', 'CavalryExport Desktop'],
    [clsid + '\\DefaultIcon', '', 'REG_SZ', '"' + executable + '",0'],
    [clsid, 'System.IsPinnedToNameSpaceTree', 'REG_DWORD', '1'],
    [clsid, 'SortOrderIndex', 'REG_DWORD', '66'],
    [clsid + '\\InProcServer32', '', 'REG_EXPAND_SZ', '%SystemRoot%\\system32\\shell32.dll'],
    [clsid + '\\Instance', 'CLSID', 'REG_SZ', '{0E5AAE11-A475-4c5b-AB00-C66DE400274E}'],
    [clsid + '\\Instance\\InitPropertyBag', 'Attributes', 'REG_DWORD', '17'],
    [clsid + '\\Instance\\InitPropertyBag', 'TargetFolderPath', 'REG_SZ', folder],
    [clsid + '\\ShellFolder', 'FolderValueFlags', 'REG_DWORD', '40'],
    [clsid + '\\ShellFolder', 'Attributes', 'REG_DWORD', '0xF080004D'],
    [hidden, id, 'REG_DWORD', '1'],
    [namespace, '', 'REG_SZ', 'CavalryExport Desktop'],
  ];
}
export async function registerExplorerFolder(folder, executable = process.execPath) {
  if (process.platform !== 'win32') return;
  for (const [key, name, type, value] of explorerEntries(folder, executable))
    await run(['add', key, ...(name ? ['/v', name] : ['/ve']), '/t', type, '/d', value, '/f']);
}
export async function unregisterExplorerFolder() {
  if (process.platform !== 'win32') return;
  for (const args of [
    ['delete', namespace, '/f'],
    ['delete', clsid, '/f'],
    ['delete', hidden, '/v', id, '/f'],
  ])
    await run(args).catch(() => {});
}
