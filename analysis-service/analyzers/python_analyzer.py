import ast
import io
import re
from pyflakes.api import check
from pyflakes.reporter import Reporter
from radon.complexity import cc_visit
from radon.metrics import mi_visit

def analyze(path, source):
    lines=source.splitlines()
    findings=[]
    def add(line, rule, category, severity, description, improvement, column=1, confidence='high'):
        findings.append(dict(filePath=path,line=max(1,line),column=max(1,column),ruleId=rule,category=category,severity=severity,description=description,improvement=improvement,source='python',confidence=confidence))
    try:
        tree=ast.parse(source, filename=path)
    except (SyntaxError, RecursionError, ValueError) as exc:
        add(getattr(exc,'lineno',1) or 1,'python/syntax','correctness','high','Python syntax could not be parsed.','Fix the syntax and run analysis again.',getattr(exc,'offset',1) or 1)
        return dict(findings=findings,metrics=dict(lines=len(lines),sourceLines=None,blankLines=sum(not x.strip() for x in lines),commentLines=sum(x.lstrip().startswith('#') for x in lines),functions=None,classes=None,documentedFunctions=None,averageFunctionLength=None,averageComplexity=None,maxNesting=None,maintainabilityIndex=None),failed=True)
    functions=[n for n in ast.walk(tree) if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef))]
    classes=[n for n in ast.walk(tree) if isinstance(n,ast.ClassDef)]
    lengths=[(n.end_lineno or n.lineno)-n.lineno+1 for n in functions]
    documented=sum(ast.get_docstring(n) is not None for n in functions)
    for n in functions:
        length=(n.end_lineno or n.lineno)-n.lineno+1
        if length>50:add(n.lineno,'python/long-function','maintainability','medium',f'Function spans {length} lines.','Split the function into smaller named steps.')
        if len(n.args.posonlyargs)+len(n.args.args)+len(n.args.kwonlyargs)>5:add(n.lineno,'python/max-params','maintainability','low','Function has more than five parameters.','Group related parameters into a small data object.')
        if not ast.get_docstring(n):add(n.lineno,'python/missing-docstring','documentation','informational','Function has no docstring.','Add a brief docstring describing its purpose and inputs.')
    for scope in [tree,*classes]:
        seen=set()
        for n in scope.body:
            if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)):
                if n.name in seen:add(n.lineno,'python/duplicate-function','maintainability','medium','Function name is defined more than once in this scope.','Keep one definition or rename the functions.')
                seen.add(n.name)
    branches=(ast.If,ast.For,ast.AsyncFor,ast.While,ast.Try,ast.With,ast.AsyncWith,ast.Match)
    def depth(node, level=0):
        own=level+(1 if isinstance(node,branches) else 0)
        return max([own,*[depth(c,own) for c in ast.iter_child_nodes(node)]])
    try:max_nesting=depth(tree)
    except RecursionError:max_nesting=None
    if max_nesting is not None and max_nesting>4:add(1,'python/max-depth','complexity','medium',f'Maximum nesting depth is {max_nesting}.','Extract nested logic into helper functions.')
    try:
        blocks=cc_visit(source)
        complexities=[b.complexity for b in blocks]
        for b in blocks:
            if b.complexity>10:add(b.lineno,'python/complexity','complexity','medium',f'Cyclomatic complexity is {b.complexity}.','Reduce branches or split this function.')
        mi=mi_visit(source, True)
    except (ValueError,RecursionError):complexities=[];mi=None
    output=io.StringIO();errors=io.StringIO()
    try:check(source,path,Reporter(output,errors))
    except (SyntaxError,RecursionError):pass
    for message in (output.getvalue()+errors.getvalue()).splitlines():
        match=re.match(r'^.*?:(\d+):(?:(\d+):)?\s*(.*)$',message)
        if not match:continue
        line,column,detail=match.groups()
        if 'undefined name' in detail:rule='python/undefined-name';category='correctness';severity='high';description='A name is used without a definition.';improvement='Define or import the name before using it.'
        elif 'imported but unused' in detail:rule='python/unused-import';category='maintainability';severity='low';description='An import is not used.';improvement='Remove the unused import.'
        elif 'local variable' in detail and 'never used' in detail:rule='python/unused-variable';category='maintainability';severity='low';description='A local variable is never used.';improvement='Remove it or use its value.'
        else:continue
        add(int(line),rule,category,severity,description,improvement,int(column or 1))
    for i,line in enumerate(lines,1):
        if re.search(r'(?i)\b(password|api[_-]?key|secret|token)\s*=\s*[\"\'][^\"\']{6,}[\"\']',line):add(i,'security/potential-secret','security','high','Potential hardcoded credential detected; value redacted.','Use an environment variable or secret manager.',confidence='medium')
    for n in ast.walk(tree):
        if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and n.func.id in {'eval','exec'}:add(n.lineno,'security/dynamic-execution','security','high','Dynamic code execution can be unsafe.','Avoid eval or exec with untrusted input.',confidence='medium')
        if isinstance(n,ast.Call) and isinstance(n.func,ast.Attribute) and n.func.attr=='run' and isinstance(n.func.value,ast.Name) and n.func.value=='subprocess':add(n.lineno,'security/subprocess','security','medium','Subprocess invocation requires careful input handling.','Use fixed commands and avoid shell=True.',confidence='low')
    source_lines=sum(bool(x.strip()) and not x.lstrip().startswith('#') for x in lines)
    return dict(findings=findings,metrics=dict(lines=len(lines),sourceLines=source_lines,blankLines=sum(not x.strip() for x in lines),commentLines=sum(x.lstrip().startswith('#') for x in lines),functions=len(functions),classes=len(classes),documentedFunctions=documented,averageFunctionLength=sum(lengths)/len(lengths) if lengths else None,averageComplexity=sum(complexities)/len(complexities) if complexities else None,maxNesting=max_nesting,maintainabilityIndex=mi),failed=False)
