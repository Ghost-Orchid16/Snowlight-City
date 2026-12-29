/** Asks for the files of the first picture. main.ts imports this before all else, so that they are on their way while the map is still being worked out. */
import { fileOf, FIRST_FILES, modelUrl } from './files';

if ((new URLSearchParams(window.location.search).get('view') ?? 'city').startsWith('city')) for (const name of FIRST_FILES) void fileOf(modelUrl(`${name}.glb`));
