// Explicit asset preparation only. App builds and runtime never fetch remote fonts.
import {mkdir,writeFile} from 'node:fs/promises';
const families=[['Jost','jost'],['Inter','inter'],['Poppins','poppins'],['Manrope','manrope'],['DM Sans','dmsans'],['Space Grotesk','spacegrotesk'],['Playfair Display','playfairdisplay'],['Space Mono','spacemono']];
await mkdir('public/fonts',{recursive:true});
const css=[];
async function get(url){const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Font download failed: '+r.status);return r;}
for(const [family,folder] of families){
 const weights=family==='Space Mono'?'400;700':family==='Playfair Display'?'400;500;600;700;800': '400;500;600;700;800';
 const source=await(await get('https://fonts.googleapis.com/css2?family='+family.replaceAll(' ','+')+':wght@'+weights+'&display=swap')).text();
 const faces=[...source.matchAll(/\/\* latin \*\/\s*(@font-face\s*\{[\s\S]*?\})/g)];if(!faces.length)throw Error('Latin font subset missing for '+family);
 const files=new Map();
 for(const [,face] of faces){
  const url=face.match(/url\((https:[^)]+)\)/)?.[1];if(!url)throw Error('Font URL missing');
  if(!files.has(url)){const path=folder+'-'+files.size+'.woff2';await writeFile('public/fonts/'+path,new Uint8Array(await(await get(url)).arrayBuffer()));files.set(url,path);}
  css.push(face.replace(url,'/fonts/'+files.get(url)));
 }
 await writeFile('public/fonts/'+folder+'-OFL.txt',await(await get('https://raw.githubusercontent.com/google/fonts/main/ofl/'+folder+'/OFL.txt')).text());
 console.log('Bundled '+family+' (Latin subset).');
}
await writeFile('public/fonts/theme-fonts.css',css.join('\n\n')+'\n');
await writeFile('public/fonts/README.txt','Locally hosted Latin subsets from Google Fonts (fonts.googleapis.com / fonts.gstatic.com). Family licenses are included beside the files. Regenerate explicitly from REACT with: node scripts/fetch-theme-fonts.mjs\n');
