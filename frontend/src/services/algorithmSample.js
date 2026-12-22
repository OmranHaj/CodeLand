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
export function algorithmSampleCode(id, studentCode) {
  if (!samples[id] || /\bmain\s*\(/.test(studentCode)) return studentCode;
  let prefix = '';
  if (id === 'lst-reverse' && !/\b(?:struct|class)\s+ListNode\s*\{/.test(studentCode)) prefix = 'struct ListNode {int val;ListNode* next;ListNode(int x):val(x),next(nullptr){}};';
  if (id === 'tre-structure-bst' && !/\b(?:struct|class)\s+TreeNode\s*\{/.test(studentCode)) prefix = 'struct TreeNode {int val;TreeNode* left;TreeNode* right;TreeNode(int x):val(x),left(nullptr),right(nullptr){}};';
  return `#include <iostream>\n#include <vector>\n#include <string>\n${prefix}\n${studentCode}\nint main(){${samples[id]}}`;
}
