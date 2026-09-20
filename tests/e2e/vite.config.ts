import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config';
export default mergeConfig(base, defineConfig({server:{port:4173,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:18080',changeOrigin:true},'/__test':{target:'http://127.0.0.1:18080',changeOrigin:true}}}}));
