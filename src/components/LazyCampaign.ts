import { lazyPage } from '../lazyPage';

/** The Campaign tab's code, loaded when the tab first opens. */
export default lazyPage(() => import('./HogwartsCampaign'));
