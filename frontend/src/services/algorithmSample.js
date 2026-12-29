// Public examples for the original function-only lessons. Hidden grading cases live on the server.
const samples = {
  'arr-traversal': 'std::cout << accessLocker({4,9},1);',
  'arr-two-pointers': 'std::cout << std::boolalpha << findPair({1,4,8},5);',
  'lst-nodes': 'ListNode a(5); ListNode* h=pushFront(&a,2); if(h) std::cout << h->val;',
  'lst-reverse': 'ListNode a(10),b(20); a.next=&b;auto h=reverse(&a);if(h) std::cout << h->val;',
  'stk-lifo': 'std::cout << std::boolalpha << checkParentheses("(())");',
  'srt-binary-search': 'std::cout << findIndex({3,6,9},6);',
  'tre-structure-bst': 'TreeNode r(10),l(4);r.left=&l;auto node=findInBST(&r,4);if(node) std::cout << node->val;',
  'hsh-lookup-chaining': 'std::vector<int> a{1,4,8};for(int i: solveTwoSum(a,5)) std::cout << i << " ";',
  'grp-bfs-traversal': 'std::cout << countVisited(0,{{1},{0}});',
  'dyn-fib-memo': 'std::cout << fib(6);',
};

const pythonSamples = {
  'arr-traversal': 'print(accessLocker([4, 9], 1))',
  'arr-two-pointers': 'print(findPair([1, 4, 8], 5))',
  'lst-nodes': '_a = ListNode(5)\n_h = pushFront(_a, 2)\nif _h is not None:\n    print(_h.val)',
  'lst-reverse': '_a = ListNode(10)\n_b = ListNode(20)\n_a.next = _b\n_h = reverse(_a)\nif _h is not None:\n    print(_h.val)',
  'stk-lifo': 'print(checkParentheses("(())"))',
  'srt-binary-search': 'print(findIndex([3, 6, 9], 6))',
  'tre-structure-bst': '_r = TreeNode(10)\n_l = TreeNode(4)\n_r.left = _l\n_node = findInBST(_r, 4)\nif _node is not None:\n    print(_node.val)',
  'hsh-lookup-chaining': 'print(" ".join(str(i) for i in solveTwoSum([1, 4, 8], 5)))',
  'grp-bfs-traversal': 'print(countVisited(0, [[1], [0]]))',
  'dyn-fib-memo': 'print(fib(6))',
};

const jsSamples = {
  'arr-traversal': 'console.log(accessLocker([4, 9], 1));',
  'arr-two-pointers': 'console.log(findPair([1, 4, 8], 5));',
  'lst-nodes': 'const _a = new ListNode(5); const _h = pushFront(_a, 2); if (_h) console.log(_h.val);',
  'lst-reverse': 'const _a = new ListNode(10); const _b = new ListNode(20); _a.next = _b; const _h = reverse(_a); if (_h) console.log(_h.val);',
  'stk-lifo': 'console.log(checkParentheses("(())"));',
  'srt-binary-search': 'console.log(findIndex([3, 6, 9], 6));',
  'tre-structure-bst': 'const _r = new TreeNode(10); const _l = new TreeNode(4); _r.left = _l; const _n = findInBST(_r, 4); if (_n) console.log(_n.val);',
  'hsh-lookup-chaining': 'console.log(solveTwoSum([1, 4, 8], 5).join(" "));',
  'grp-bfs-traversal': 'console.log(countVisited(0, [[1], [0]]));',
  'dyn-fib-memo': 'console.log(fib(6));',
};

const sampleDetails = {
  'arr-traversal': { call: 'accessLocker({4, 9}, 1)', expected: '9' },
  'arr-two-pointers': { call: 'findPair({1, 4, 8}, 5)', expected: 'true' },
  'lst-nodes': { call: 'pushFront(&node(5), 2)->val', expected: '2' },
  'lst-reverse': { call: 'reverse(10 -> 20)->val', expected: '20' },
  'stk-lifo': { call: 'checkParentheses("(())")', expected: 'true' },
  'srt-binary-search': { call: 'findIndex({3, 6, 9}, 6)', expected: '1' },
  'tre-structure-bst': { call: 'findInBST(root(10, left=4), 4)->val', expected: '4' },
  'hsh-lookup-chaining': { call: 'solveTwoSum({1, 4, 8}, 5)', expected: '0 1' },
  'grp-bfs-traversal': { call: 'countVisited(0, {{1}, {0}})', expected: '2' },
  'dyn-fib-memo': { call: 'fib(6)', expected: '8' },
};

const sampleDetailsPython = {
  'arr-traversal': { call: 'accessLocker([4, 9], 1)', expected: '9' },
  'arr-two-pointers': { call: 'findPair([1, 4, 8], 5)', expected: 'True' },
  'lst-nodes': { call: 'pushFront(ListNode(5), 2).val', expected: '2' },
  'lst-reverse': { call: 'reverse(10 -> 20).val', expected: '20' },
  'stk-lifo': { call: 'checkParentheses("(())")', expected: 'True' },
  'srt-binary-search': { call: 'findIndex([3, 6, 9], 6)', expected: '1' },
  'tre-structure-bst': { call: 'findInBST(root(10, left=4), 4).val', expected: '4' },
  'hsh-lookup-chaining': { call: 'solveTwoSum([1, 4, 8], 5)', expected: '0 1' },
  'grp-bfs-traversal': { call: 'countVisited(0, [[1], [0]])', expected: '2' },
  'dyn-fib-memo': { call: 'fib(6)', expected: '8' },
};

const sampleDetailsJs = {
  'arr-traversal': { call: 'accessLocker([4, 9], 1)', expected: '9' },
  'arr-two-pointers': { call: 'findPair([1, 4, 8], 5)', expected: 'true' },
  'lst-nodes': { call: 'pushFront(new ListNode(5), 2).val', expected: '2' },
  'lst-reverse': { call: 'reverse(10 -> 20).val', expected: '20' },
  'stk-lifo': { call: 'checkParentheses("(())")', expected: 'true' },
  'srt-binary-search': { call: 'findIndex([3, 6, 9], 6)', expected: '1' },
  'tre-structure-bst': { call: 'findInBST(root(10, left=4), 4).val', expected: '4' },
  'hsh-lookup-chaining': { call: 'solveTwoSum([1, 4, 8], 5)', expected: '0 1' },
  'grp-bfs-traversal': { call: 'countVisited(0, [[1], [0]])', expected: '2' },
  'dyn-fib-memo': { call: 'fib(6)', expected: '8' },
};

export function getAlgorithmSampleInfo(id, language = 'cpp') {
  if (language === 'python') return sampleDetailsPython[id] || null;
  if (language === 'javascript') return sampleDetailsJs[id] || null;
  return sampleDetails[id] || null;
}

export function algorithmSampleCode(id, studentCode, language = 'cpp') {
  if (language === 'python') {
    if (!pythonSamples[id] || /if\s+__name__\s*==\s*['"]__main__['"]/.test(studentCode)) return studentCode;
    let prefix = '';
    if ((id === 'lst-nodes' || id === 'lst-reverse') && !/\bclass\s+ListNode\b/.test(studentCode)) {
      prefix = 'class ListNode:\n    def __init__(self, val, next=None):\n        self.val = val\n        self.next = next\n\n';
    }
    if (id === 'tre-structure-bst' && !/\bclass\s+TreeNode\b/.test(studentCode)) {
      prefix = 'class TreeNode:\n    def __init__(self, val, left=None, right=None):\n        self.val = val\n        self.left = left\n        self.right = right\n\n';
    }
    return `${prefix}${studentCode}\n\n${pythonSamples[id]}\n`;
  }

  if (language === 'javascript') {
    if (!jsSamples[id] || /\b(process\.stdin|readline)\b/.test(studentCode)) return studentCode;
    let prefix = '';
    if ((id === 'lst-nodes' || id === 'lst-reverse') && !/\b(?:class|function)\s+ListNode\b/.test(studentCode)) {
      prefix = 'class ListNode { constructor(val, next = null) { this.val = val; this.next = next; } }\n\n';
    }
    if (id === 'tre-structure-bst' && !/\b(?:class|function)\s+TreeNode\b/.test(studentCode)) {
      prefix = 'class TreeNode { constructor(val, left = null, right = null) { this.val = val; this.left = left; this.right = right; } }\n\n';
    }
    return `${prefix}${studentCode}\n\n${jsSamples[id]}\n`;
  }

  if (!samples[id] || /\bmain\s*\(/.test(studentCode)) return studentCode;
  let prefix = '';
  if (id === 'lst-reverse' && !/\b(?:struct|class)\s+ListNode\s*\{/.test(studentCode)) prefix = 'struct ListNode {int val;ListNode* next;ListNode(int x):val(x),next(nullptr){}};';
  if (id === 'tre-structure-bst' && !/\b(?:struct|class)\s+TreeNode\s*\{/.test(studentCode)) prefix = 'struct TreeNode {int val;TreeNode* left;TreeNode* right;TreeNode(int x):val(x),left(nullptr),right(nullptr){}};';
  return `#include <iostream>\n#include <vector>\n#include <string>\n${prefix}\n${studentCode}\nint main(){${samples[id]}}`;
}
