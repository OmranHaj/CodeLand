import { randomUUID } from "node:crypto";

export type AlgorithmLanguage = 'cpp' | 'python' | 'javascript';

/** Server-only tests for the original function-based algorithm lessons. The student's editor is unchanged. */
const cppCases: Record<string, { prefix?: string; bodies: string[] }> = {
  'arr-traversal': {bodies:[`std::cout << (accessLocker({12,28,45}, 2)==45);`,`std::cout << (accessLocker({-8,0,9}, 0)==-8);`,`std::cout << (accessLocker({7}, 0)==7);`]},
  'arr-two-pointers': {bodies:[`std::cout << (findPair({1,3,7,9}, 10)==true);`,`std::cout << (findPair({1,3,7,9}, 11)==false);`,`std::cout << (findPair({-5,-2,4,8}, 2)==true);`,`std::cout << (findPair({2}, 4)==false);`]},
  'lst-nodes': {bodies:[`ListNode a(5); ListNode* h=pushFront(&a,7); std::cout << (h && h->val==7 && h->next==&a);`,`ListNode* h=pushFront(nullptr,-2); std::cout << (h && h->val==-2 && h->next==nullptr);`,`ListNode a(1),b(2); a.next=&b; ListNode* h=pushFront(&a,0); std::cout << (h && h->val==0 && h->next==&a && a.next==&b);`]},
  'lst-reverse': {prefix:'struct ListNode { int val; ListNode* next; ListNode(int x):val(x),next(nullptr){} };',bodies:[`ListNode a(1),b(2),c(3); a.next=&b;b.next=&c; auto h=reverse(&a);std::cout << (h==&c && c.next==&b && b.next==&a && a.next==nullptr);`,`ListNode a(8);auto h=reverse(&a);std::cout << (h==&a && a.next==nullptr);`,`std::cout << (reverse(nullptr)==nullptr);`]},
  'stk-lifo': {bodies:[`std::cout << (checkParentheses("(()())")==true);`,`std::cout << (checkParentheses(")(")==false);`,`std::cout << (checkParentheses("(()")==false);`,`std::cout << (checkParentheses("")==true);`]},
  'srt-binary-search': {bodies:[`std::cout << (findIndex({1,3,7,10},7)==2);`,`std::cout << (findIndex({1,3,7,10},2)==-1);`,`std::cout << (findIndex({},2)==-1);`,`std::cout << (findIndex({-8,-2,0,4},-8)==0);`]},
  'tre-structure-bst': {prefix:'struct TreeNode { int val; TreeNode* left; TreeNode* right; TreeNode(int x):val(x),left(nullptr),right(nullptr){} };',bodies:[`TreeNode r(5),l(2),q(8);r.left=&l;r.right=&q;std::cout << (findInBST(&r,8)==&q);`,`TreeNode r(5),l(2);r.left=&l;std::cout << (findInBST(&r,2)==&l && findInBST(&r,7)==nullptr);`,`std::cout << (findInBST(nullptr,5)==nullptr);`]},
  'hsh-lookup-chaining': {bodies:[`std::vector<int> a{2,7,11,15};auto v=solveTwoSum(a,9);std::cout << (v.size()==2 && v[0]>=0 && v[1]>=0 && v[0]<4 && v[1]<4 && v[0]!=v[1] && a[v[0]]+a[v[1]]==9);`,`std::vector<int> a{3,3};auto v=solveTwoSum(a,6);std::cout << (v.size()==2 && v[0]>=0 && v[1]>=0 && v[0]<2 && v[1]<2 && v[0]!=v[1]);`,`std::vector<int> a{1,2,3};std::cout << solveTwoSum(a,12).empty();`]},
  'grp-bfs-traversal': {bodies:[`std::cout << (countVisited(0,{{1,2},{0,2},{0,1},{}})==3);`,`std::cout << (countVisited(3,{{1},{0},{},{}})==1);`,`std::cout << (countVisited(1,{{1},{0,2},{1,3},{2}})==4);`,`std::cout << (countVisited(0,{{0,1,1},{0}})==2);`]},
  'dyn-fib-memo': {bodies:[`std::cout << (fib(0)==0 && fib(1)==1);`,`std::cout << (fib(7)==13);`,`std::cout << (fib(15)==610);`,`std::cout << (fib(30)==832040);`]}
};

const pythonListNode = `class ListNode:\n    def __init__(self, val, next=None):\n        self.val = val\n        self.next = next`;
const pythonTreeNode = `class TreeNode:\n    def __init__(self, val, left=None, right=None):\n        self.val = val\n        self.left = left\n        self.right = right`;

const pythonCases: Record<string, { prefix?: string; prefixCheck?: RegExp; bodies: string[] }> = {
  'arr-traversal': {
    bodies: [
      `ok = (accessLocker([12, 28, 45], 2) == 45)`,
      `ok = (accessLocker([-8, 0, 9], 0) == -8)`,
      `ok = (accessLocker([7], 0) == 7)`,
    ],
  },
  'arr-two-pointers': {
    bodies: [
      `ok = (findPair([1, 3, 7, 9], 10) is True)`,
      `ok = (findPair([1, 3, 7, 9], 11) is False)`,
      `ok = (findPair([-5, -2, 4, 8], 2) is True)`,
      `ok = (findPair([2], 4) is False)`,
    ],
  },
  'lst-nodes': {
    prefix: pythonListNode,
    prefixCheck: /\bclass\s+ListNode\b/,
    bodies: [
      `a = ListNode(5)\nh = pushFront(a, 7)\nok = bool(h is not None and h.val == 7 and h.next is a)`,
      `h = pushFront(None, -2)\nok = bool(h is not None and h.val == -2 and h.next is None)`,
      `a = ListNode(1)\nb = ListNode(2)\na.next = b\nh = pushFront(a, 0)\nok = bool(h is not None and h.val == 0 and h.next is a and a.next is b)`,
    ],
  },
  'lst-reverse': {
    prefix: pythonListNode,
    prefixCheck: /\bclass\s+ListNode\b/,
    bodies: [
      `a = ListNode(1)\nb = ListNode(2)\nc = ListNode(3)\na.next = b\nb.next = c\nh = reverse(a)\nok = bool(h is c and c.next is b and b.next is a and a.next is None)`,
      `a = ListNode(8)\nh = reverse(a)\nok = bool(h is a and a.next is None)`,
      `ok = (reverse(None) is None)`,
    ],
  },
  'stk-lifo': {
    bodies: [
      `ok = (checkParentheses("(()())") is True)`,
      `ok = (checkParentheses(")(") is False)`,
      `ok = (checkParentheses("(()") is False)`,
      `ok = (checkParentheses("") is True)`,
    ],
  },
  'srt-binary-search': {
    bodies: [
      `ok = (findIndex([1, 3, 7, 10], 7) == 2)`,
      `ok = (findIndex([1, 3, 7, 10], 2) == -1)`,
      `ok = (findIndex([], 2) == -1)`,
      `ok = (findIndex([-8, -2, 0, 4], -8) == 0)`,
    ],
  },
  'tre-structure-bst': {
    prefix: pythonTreeNode,
    prefixCheck: /\bclass\s+TreeNode\b/,
    bodies: [
      `r = TreeNode(5)\nl = TreeNode(2)\nq = TreeNode(8)\nr.left = l\nr.right = q\nok = (findInBST(r, 8) is q)`,
      `r = TreeNode(5)\nl = TreeNode(2)\nr.left = l\nok = (findInBST(r, 2) is l and findInBST(r, 7) is None)`,
      `ok = (findInBST(None, 5) is None)`,
    ],
  },
  'hsh-lookup-chaining': {
    bodies: [
      `a = [2, 7, 11, 15]\nv = list(solveTwoSum(a, 9))\nok = (len(v) == 2 and 0 <= v[0] < 4 and 0 <= v[1] < 4 and v[0] != v[1] and a[v[0]] + a[v[1]] == 9)`,
      `a = [3, 3]\nv = list(solveTwoSum(a, 6))\nok = (len(v) == 2 and 0 <= v[0] < 2 and 0 <= v[1] < 2 and v[0] != v[1])`,
      `a = [1, 2, 3]\nok = (len(list(solveTwoSum(a, 12))) == 0)`,
    ],
  },
  'grp-bfs-traversal': {
    bodies: [
      `ok = (countVisited(0, [[1, 2], [0, 2], [0, 1], []]) == 3)`,
      `ok = (countVisited(3, [[1], [0], [], []]) == 1)`,
      `ok = (countVisited(1, [[1], [0, 2], [1, 3], [2]]) == 4)`,
      `ok = (countVisited(0, [[0, 1, 1], [0]]) == 2)`,
    ],
  },
  'dyn-fib-memo': {
    bodies: [
      `ok = (fib(0) == 0 and fib(1) == 1)`,
      `ok = (fib(7) == 13)`,
      `ok = (fib(15) == 610)`,
      `ok = (fib(30) == 832040)`,
    ],
  },
};

const jsListNode = `class ListNode { constructor(val, next = null) { this.val = val; this.next = next; } }`;
const jsTreeNode = `class TreeNode { constructor(val, left = null, right = null) { this.val = val; this.left = left; this.right = right; } }`;

const jsCases: Record<string, { prefix?: string; prefixCheck?: RegExp; bodies: string[] }> = {
  'arr-traversal': {
    bodies: [
      `ok = (accessLocker([12, 28, 45], 2) === 45);`,
      `ok = (accessLocker([-8, 0, 9], 0) === -8);`,
      `ok = (accessLocker([7], 0) === 7);`,
    ],
  },
  'arr-two-pointers': {
    bodies: [
      `ok = (findPair([1, 3, 7, 9], 10) === true);`,
      `ok = (findPair([1, 3, 7, 9], 11) === false);`,
      `ok = (findPair([-5, -2, 4, 8], 2) === true);`,
      `ok = (findPair([2], 4) === false);`,
    ],
  },
  'lst-nodes': {
    prefix: jsListNode,
    prefixCheck: /\b(?:class|function)\s+ListNode\b/,
    bodies: [
      `const a = new ListNode(5); const h = pushFront(a, 7); ok = Boolean(h && h.val === 7 && h.next === a);`,
      `const h = pushFront(null, -2); ok = Boolean(h && h.val === -2 && h.next === null);`,
      `const a = new ListNode(1); const b = new ListNode(2); a.next = b; const h = pushFront(a, 0); ok = Boolean(h && h.val === 0 && h.next === a && a.next === b);`,
    ],
  },
  'lst-reverse': {
    prefix: jsListNode,
    prefixCheck: /\b(?:class|function)\s+ListNode\b/,
    bodies: [
      `const a = new ListNode(1); const b = new ListNode(2); const c = new ListNode(3); a.next = b; b.next = c; const h = reverse(a); ok = (h === c && c.next === b && b.next === a && a.next === null);`,
      `const a = new ListNode(8); const h = reverse(a); ok = (h === a && a.next === null);`,
      `ok = (reverse(null) === null);`,
    ],
  },
  'stk-lifo': {
    bodies: [
      `ok = (checkParentheses("(()())") === true);`,
      `ok = (checkParentheses(")(") === false);`,
      `ok = (checkParentheses("(()") === false);`,
      `ok = (checkParentheses("") === true);`,
    ],
  },
  'srt-binary-search': {
    bodies: [
      `ok = (findIndex([1, 3, 7, 10], 7) === 2);`,
      `ok = (findIndex([1, 3, 7, 10], 2) === -1);`,
      `ok = (findIndex([], 2) === -1);`,
      `ok = (findIndex([-8, -2, 0, 4], -8) === 0);`,
    ],
  },
  'tre-structure-bst': {
    prefix: jsTreeNode,
    prefixCheck: /\b(?:class|function)\s+TreeNode\b/,
    bodies: [
      `const r = new TreeNode(5); const l = new TreeNode(2); const q = new TreeNode(8); r.left = l; r.right = q; ok = (findInBST(r, 8) === q);`,
      `const r = new TreeNode(5); const l = new TreeNode(2); r.left = l; ok = (findInBST(r, 2) === l && findInBST(r, 7) === null);`,
      `ok = (findInBST(null, 5) === null);`,
    ],
  },
  'hsh-lookup-chaining': {
    bodies: [
      `const a = [2, 7, 11, 15]; const v = solveTwoSum(a, 9); ok = (Array.isArray(v) && v.length === 2 && v[0] >= 0 && v[1] >= 0 && v[0] < 4 && v[1] < 4 && v[0] !== v[1] && a[v[0]] + a[v[1]] === 9);`,
      `const a = [3, 3]; const v = solveTwoSum(a, 6); ok = (Array.isArray(v) && v.length === 2 && v[0] >= 0 && v[1] >= 0 && v[0] < 2 && v[1] < 2 && v[0] !== v[1]);`,
      `const a = [1, 2, 3]; const v = solveTwoSum(a, 12); ok = (Array.isArray(v) && v.length === 0);`,
    ],
  },
  'grp-bfs-traversal': {
    bodies: [
      `ok = (countVisited(0, [[1, 2], [0, 2], [0, 1], []]) === 3);`,
      `ok = (countVisited(3, [[1], [0], [], []]) === 1);`,
      `ok = (countVisited(1, [[1], [0, 2], [1, 3], [2]]) === 4);`,
      `ok = (countVisited(0, [[0, 1, 1], [0]]) === 2);`,
    ],
  },
  'dyn-fib-memo': {
    bodies: [
      `ok = (fib(0) === 0 && fib(1) === 1);`,
      `ok = (fib(7) === 13);`,
      `ok = (fib(15) === 610);`,
      `ok = (fib(30) === 832040);`,
    ],
  },
};

export function algorithmTestSuite(slug: string, source: string, language: AlgorithmLanguage = 'cpp') {
  const marker = randomUUID();

  if (language === 'python') {
    const suite = pythonCases[slug];
    if (!suite) return null;
    const prefix = suite.prefix && !(suite.prefixCheck?.test(source)) ? `${suite.prefix}\n\n` : '';
    const branches = suite.bodies
      .map((body, i) => {
        const indented = body.split('\n').map((line) => `        ${line}`).join('\n');
        return `    ${i === 0 ? 'if' : 'elif'} _t == ${i}:\n${indented}`;
      })
      .join('\n');
    const code =
      `${prefix}${source}\n\n` +
      `import sys as _sys\n` +
      `def _run_codeland_test():\n` +
      `    _t = int(_sys.stdin.read().strip())\n` +
      `    ok = False\n` +
      `${branches}\n` +
      `    else:\n` +
      `        _sys.exit(1)\n` +
      `    print(("1" if ok else "0") + "${marker}")\n` +
      `_run_codeland_test()\n`;
    return { code, inputs: suite.bodies.map((_, i) => String(i)), expected: '1' + marker };
  }

  if (language === 'javascript') {
    const suite = jsCases[slug];
    if (!suite) return null;
    const prefix = suite.prefix && !(suite.prefixCheck?.test(source)) ? `${suite.prefix}\n\n` : '';
    const casesJs = suite.bodies.map((body, i) => `    case ${i}: { ${body} break; }`).join('\n');
    const code =
      `${prefix}${source}\n\n` +
      `(function _runCodelandTest() {\n` +
      `  const _fs = require('fs');\n` +
      `  const _t = Number(_fs.readFileSync(0, 'utf8').trim());\n` +
      `  let ok = false;\n` +
      `  switch (_t) {\n` +
      `${casesJs}\n` +
      `    default: process.exit(1);\n` +
      `  }\n` +
      `  process.stdout.write((ok ? '1' : '0') + '${marker}');\n` +
      `})();\n`;
    return { code, inputs: suite.bodies.map((_, i) => String(i)), expected: '1' + marker };
  }

  const suite = cppCases[slug];
  if (!suite) return null;
  // Some original starter functions omit the node definition. Supply it only when absent.
  const prefix = suite.prefix && !/\b(?:struct|class)\s+(?:ListNode|TreeNode)\s*\{/.test(source) ? suite.prefix : '';
  const code = `#include <iostream>\n#include <vector>\n#include <string>\n${prefix}\n${source}\nint main(){ int test; if(!(std::cin>>test))return 1; switch(test){${suite.bodies.map((body,i)=>`case ${i}: { ${body} break; }`).join('\n')} default:return 1;} std::cout << "${marker}"; }`;
  return { code, inputs: suite.bodies.map((_, i) => String(i)), expected: '1' + marker };
}
