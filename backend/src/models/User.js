import mongoose from 'mongoose';
const schema=new mongoose.Schema({fullName:{type:String,required:true,trim:true,minlength:2,maxlength:120},email:{type:String,required:true,trim:true,lowercase:true,match:/^[^\s@]+@[^\s@]+\.[^\s@]+$/},password:{type:String,required:true,select:false,minlength:60},role:{type:String,enum:['user','admin'],default:'user'},avatar:{type:String,default:''},isActive:{type:Boolean,default:true},tokenVersion:{type:Number,default:0,select:false}},{timestamps:true});
schema.index({email:1},{unique:true});
export default mongoose.models.User || mongoose.model('User',schema);
