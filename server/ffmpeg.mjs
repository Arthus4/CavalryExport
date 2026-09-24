import executable from 'ffmpeg-static';
// Electron can read ASAR files, but child_process needs the real executable path.
export default process.versions.electron
  ? executable.replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2')
  : executable;
