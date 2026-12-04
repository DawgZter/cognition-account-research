import { webSearch } from 'eve/tools/web_search';

// Search runs through AI Gateway with the project's own identity, so it needs no key of its own. Parallel
// is Gateway's search for any model. A search result is only a lead here: nothing is published until
// read_source has read the page. A model reached with a provider key uses that provider's own search.
export default webSearch({ provider: 'parallel' });
