import axios from 'axios';
const localHost=location.hostname==='127.0.0.1'?'127.0.0.1':'localhost';
export const api=axios.create({baseURL:import.meta.env.VITE_API_URL || `http://${localHost}:5000/api`,withCredentials:true,timeout:10000});
function csrf(){return document.cookie.split('; ').find(x=>x.startsWith('ci_csrf='))?.split('=')[1];}
api.interceptors.request.use(config=>{if(['post','patch','put','delete'].includes(config.method)){const value=csrf();if(value)config.headers['x-csrf-token']=value;}return config;});
export const errorMessage=error=>error.response?.data?.error || (error.code==='ECONNABORTED'?'Request timed out':'Could not connect to the server');
