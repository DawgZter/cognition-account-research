import { disableTool } from 'eve/tools';

// Pages are read with read_source, which takes public https addresses only, counts each read on the run
// and lists it on Activity. The open fetch tool is off for this specialist.
export default disableTool();
