import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const origin = host ? 'https://' + host : 'http://127.0.0.1:8192';
mkdirSync('dist',{recursive:true});
for(const file of ['style.css','assets','js','fonts','vendor']) cpSync(file,'dist/'+file,{recursive:true});
const html=readFileSync('index.html','utf8')
  .replaceAll('content="/assets/tenfold-og.jpg"', 'content="'+origin+'/assets/tenfold-og.jpg"')
  .replace('</head>', '<meta property="og:url" content="'+origin+'/">\n</head>');
writeFileSync('dist/index.html',html);
