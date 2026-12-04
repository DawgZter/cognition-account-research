import { disableTool } from 'eve/tools';

// Pages are read with read_cognition_source, which takes addresses on Cognition's own sites only. The
// open fetch tool is off for this specialist.
export default disableTool();
