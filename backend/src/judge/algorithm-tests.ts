import { randomUUID } from "node:crypto";
/** Server-only tests for the original function-based algorithm lessons. The student's editor is unchanged. */
const cases: Record<string, { prefix?: string; bodies: string[] }> = {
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

export function algorithmTestSuite(slug: string, source: string) {
  const suite = cases[slug];
  if (!suite) return null;
  // Some original starter functions omit the node definition. Supply it only when absent.
  const prefix = suite.prefix && !/\b(?:struct|class)\s+(?:ListNode|TreeNode)\s*\{/.test(source) ? suite.prefix : '';
  const marker = randomUUID();
  const code = `#include <iostream>\n#include <vector>\n#include <string>\n${prefix}\n${source}\nint main(){ int test; if(!(std::cin>>test))return 1; switch(test){${suite.bodies.map((body,i)=>`case ${i}: { ${body} break; }`).join('\n')} default:return 1;} std::cout << "${marker}"; }`;
  return { code, inputs:suite.bodies.map((_,i)=>String(i)), expected:'1' + marker };
}
