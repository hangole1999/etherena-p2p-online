import {defineConfig} from 'vite';
export default defineConfig({server:{host:'127.0.0.1',port:5294,strictPort:true,proxy:{'/signal':{target:'http://127.0.0.1:8894',ws:true,rewrite:path=>path.replace(/^\/signal/,'')}}},build:{sourcemap:false}});
