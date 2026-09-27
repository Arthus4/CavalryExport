export const meta = { title: 'Server unavailable', viewport: 'mobile', description: 'CavalryExport Desktop attend le serveur cloud, sans rendu local.' };
import DesktopLoading from '../../../src/DesktopLoading';
export default function Frame() { return <DesktopLoading error message='The server is unavailable. Please try again.' />; }
