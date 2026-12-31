import {build} from 'esbuild'
await build({entryPoints:['src/marketCheckout.mjs'],outfile:'public/discover/live5.js',platform:'browser',format:'esm',target:'es2022',minify:true,bundle:true,define:{'process.env.NODE_ENV':'"production"'}})
