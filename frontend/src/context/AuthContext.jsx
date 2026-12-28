import {createContext,useContext,useEffect,useState} from 'react';
import {api} from '../services/api';
const Context=createContext(null);
export function AuthProvider({children}){const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
useEffect(()=>{api.get('/auth/me').then(r=>setUser(r.data.data)).catch(()=>setUser(null)).finally(()=>setLoading(false));},[]);
async function login(data){const r=await api.post('/auth/login',data);setUser(r.data.data);return r.data.data;}
async function register(data){const r=await api.post('/auth/register',data);setUser(r.data.data);return r.data.data;}
async function logout(){await api.post('/auth/logout');setUser(null);}
async function updateProfile(data){const r=await api.patch('/users/profile',data);setUser(r.data.data);return r.data.data;}
async function changePassword(data){await api.patch('/users/change-password',data);setUser(null);}
return <Context.Provider value={{user,loading,login,register,logout,updateProfile,changePassword}}>{children}</Context.Provider>}
export const useAuth=()=>useContext(Context);
