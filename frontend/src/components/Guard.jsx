import {Navigate,useLocation} from 'react-router-dom';import {useAuth} from '../context/AuthContext';
export function RequireAuth({children}){const {user,loading}=useAuth(),location=useLocation();if(loading)return <div className="center">Loading account...</div>;return user?children:<Navigate to="/login" state={{from:location.pathname+location.search}} replace/>}
export function GuestOnly({children}){const {user,loading}=useAuth();if(loading)return <div className="center">Loading account...</div>;return user?<Navigate to="/dashboard" replace/>:children}

export function RequireAdmin({children}){
 const {user}=useAuth();
 return user?.role==='admin'?children:<Navigate to="/dashboard" replace/>;
}
