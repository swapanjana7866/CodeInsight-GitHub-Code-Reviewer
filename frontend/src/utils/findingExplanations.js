const rules={
 'no-unused-vars':['Unused variable','A declared value is never used.','Remove it or use it intentionally.'],
 'no-undef':['Undefined variable','This name is used without a visible declaration.','Declare it in the correct scope or fix the spelling.'],
 'complexity':['Excessive complexity','This code has too many decision paths.','Split the logic into smaller focused functions.'],
 'no-eval':['Unsafe evaluation','Dynamic evaluation can execute unintended code.','Avoid eval and use explicit, validated operations.'],
 'syntax-error':['Syntax error','The parser could not understand this file.','Fix the reported syntax before running the code.'],
 'duplicate':['Duplicate code','Similar logic appears more than once.','Extract shared behavior into a reusable function.'],
 'credential':['Potential credential exposure','A value resembles a secret or credential.','Remove it from source and rotate the credential if real.'],
 'missing-doc':['Missing documentation','A public function lacks explanatory documentation.','Add concise documentation describing inputs and outputs.'],
 'unused-import':['Unused import','An imported module is not referenced.','Remove the import or use it intentionally.'],
};
export function getLocalExplanation(f={}){const id=String(f.ruleId||'').toLowerCase();const hit=Object.entries(rules).find(([k])=>id.includes(k)||id.includes(k.replace('no-','')));const [title,why,fix]=hit?hit[1]:['Static analysis finding','The analyzer reported a potential issue that should be reviewed in context.','Review the finding, confirm whether it is valid, and apply the smallest safe change.'];return {title,explanation:String(f.description||'No description was provided.'),why,recommendation:String(f.improvement||fix),example:null,source:'Local Explanation',ruleId:f.ruleId||'unknown'};}
