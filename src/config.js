import fs from 'fs';
import yaml from 'js-yaml';

export function loadConfig(file) {
const txt = fs.readFileSync(file, 'utf8');
return yaml.load(txt);
}
