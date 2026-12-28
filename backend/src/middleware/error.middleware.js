export function errorHandler(err,_req,res,_next) {
 let status = err.statusCode || 500;
 let message = status >= 500 ? (err.expose ? err.message : 'Internal server error') : err.message;
 if (err.name === 'ValidationError') { status=400; message=Object.values(err.errors).map(e=>e.message).join('; '); }
 if (err.name === 'CastError') { status=400; message='Invalid identifier'; }
 if (err.code === 11000) { status=409; message='A record with that value already exists'; }
 if (err.type === 'entity.too.large') { status=413; message='Request body is too large'; }
 if (status >= 500) console.error('Request failed:', err.name);
 res.status(status).json({success:false,error:message});
}
