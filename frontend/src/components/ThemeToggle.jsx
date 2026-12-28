import {Moon,Sun} from 'lucide-react';import {useTheme} from '../context/ThemeContext';
export default function ThemeToggle(){const {theme,toggle}=useTheme();return <button className="icon-button" onClick={toggle} aria-label={`Switch to ${theme==='dark'?'light':'dark'} theme`}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>}
