import {createContext,useContext,useEffect,useState} from 'react';
const Context=createContext(null);
export function ThemeProvider({children}){const [theme,setTheme]=useState(()=>localStorage.getItem('ci_theme')||'dark');useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('ci_theme',theme)},[theme]);return <Context.Provider value={{theme,toggle:()=>setTheme(x=>x==='dark'?'light':'dark')}}>{children}</Context.Provider>}
export const useTheme=()=>useContext(Context);
