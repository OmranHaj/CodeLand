/**
 * Python and JavaScript equivalents for the 10 original Algorithm & Data Structures lessons.
 * Kept separate from algorithmWorldLevels.js so the existing C++ contract stays untouched.
 * Function names match the C++ starters so the server harnesses and student docs stay aligned.
 */

export const ALGO_LANGUAGES = [
  { id: "cpp", label: "C++", monaco: "cpp", title: "C++ IMPLEMENTATION" },
  { id: "python", label: "Python", monaco: "python", title: "PYTHON IMPLEMENTATION" },
  { id: "javascript", label: "JavaScript", monaco: "javascript", title: "JAVASCRIPT IMPLEMENTATION" },
];

export const ALGO_MULTI_LANG = {
  "arr-traversal": {
    python: {
      starterCode: `# Write a Python function that accesses the locker element at the given index
def accessLocker(lockers, index):
    # Write direct access code here:
    return lockers[index]
`,
      referenceCode: `# Python: Contiguous List & Direct Indexing O(1)
def get_element(arr, index):
    if 0 <= index < len(arr):
        return arr[index]  # O(1) Instant Access!
    raise IndexError("Index out of bounds")

if __name__ == "__main__":
    lockers = [12, 28, 45, 67, 89, 94]
    print("Locker 2:", get_element(lockers, 2))  # 45
`,
    },
    javascript: {
      starterCode: `// Write a JavaScript function that accesses the locker element at the given index
function accessLocker(lockers, index) {
  // Write direct access code here:
  return lockers[index];
}
`,
      referenceCode: `// JavaScript: Array & Direct Indexing O(1)
function getElement(arr, index) {
  if (index >= 0 && index < arr.length) {
    return arr[index]; // O(1) Instant Access!
  }
  throw new RangeError("Index out of bounds");
}

const lockers = [12, 28, 45, 67, 89, 94];
console.log("Locker 2:", getElement(lockers, 2)); // 45
`,
    },
  },

  "arr-two-pointers": {
    python: {
      starterCode: `# Complete the two-pointers function to find if two numbers add up to target
def findPair(arr, target):
    left, right = 0, len(arr) - 1
    while left < right:
        current_sum = arr[left] + arr[right]
        if current_sum == target:
            return True
        if current_sum < target:
            left += 1
        else:
            right -= 1
    return False
`,
      referenceCode: `# Python: Two Pointers Technique in Sorted Array O(N)
def two_sum_sorted(arr, target):
    left, right = 0, len(arr) - 1

    while left < right:
        current_sum = arr[left] + arr[right]
        if current_sum == target:
            return (left, right)  # Match found in O(N)!
        elif current_sum < target:
            left += 1   # Need larger sum -> advance left
        else:
            right -= 1  # Need smaller sum -> decrement right
    return None
`,
    },
    javascript: {
      starterCode: `// Complete the two-pointers function to find if two numbers add up to target
function findPair(arr, target) {
  let left = 0;
  let right = arr.length - 1;
  while (left < right) {
    const sum = arr[left] + arr[right];
    if (sum === target) return true;
    if (sum < target) left++;
    else right--;
  }
  return false;
}
`,
      referenceCode: `// JavaScript: Two Pointers Technique in Sorted Array O(N)
function twoSumSorted(arr, target) {
  let left = 0;
  let right = arr.length - 1;

  while (left < right) {
    const currentSum = arr[left] + arr[right];
    if (currentSum === target) {
      return [left, right]; // Match found in O(N)!
    } else if (currentSum < target) {
      left++;  // Need larger sum -> advance left
    } else {
      right--; // Need smaller sum -> decrement right
    }
  }
  return null;
}
`,
    },
  },

  "lst-nodes": {
    python: {
      starterCode: `# Complete the prepend function to add a node at the head of a linked list
class ListNode:
    def __init__(self, val, next=None):
        self.val = val
        self.next = next

def pushFront(head, val):
    node = ListNode(val)
    node.next = head
    return node
`,
      referenceCode: `# Python: Singly Linked List Node & Prepend O(1)
class ListNode:
    def __init__(self, val, next=None):
        self.val = val
        self.next = next

def prepend(head, new_val):
    # O(1) instant prepend - no shifting needed!
    new_node = ListNode(new_val)
    new_node.next = head
    return new_node  # New head of the list
`,
    },
    javascript: {
      starterCode: `// Complete the prepend function to add a node at the head of a linked list
class ListNode {
  constructor(val, next = null) {
    this.val = val;
    this.next = next;
  }
}

function pushFront(head, val) {
  const node = new ListNode(val);
  node.next = head;
  return node;
}
`,
      referenceCode: `// JavaScript: Singly Linked List Node & Prepend O(1)
class ListNode {
  constructor(val, next = null) {
    this.val = val;
    this.next = next;
  }
}

function prepend(head, newVal) {
  // O(1) instant prepend - no shifting needed!
  const newNode = new ListNode(newVal);
  newNode.next = head;
  return newNode; // New head of the list
}
`,
    },
  },

  "lst-reverse": {
    python: {
      starterCode: `# Complete the linked list reversal algorithm in Python
def reverse(head):
    prev = None
    curr = head
    while curr:
        nxt = curr.next
        curr.next = prev
        prev = curr
        curr = nxt
    return prev
`,
      referenceCode: `# Python: Reverse Singly Linked List In-Place O(N)
def reverse_list(head):
    prev = None
    curr = head

    while curr is not None:
        next_temp = curr.next  # Guard the rest of the list
        curr.next = prev       # Reverse the pointer
        prev = curr            # Move prev forward
        curr = next_temp       # Move curr forward
    return prev  # New head of reversed list
`,
    },
    javascript: {
      starterCode: `// Complete the linked list reversal algorithm in JavaScript
function reverse(head) {
  let prev = null;
  let curr = head;
  while (curr) {
    const nxt = curr.next;
    curr.next = prev;
    prev = curr;
    curr = nxt;
  }
  return prev;
}
`,
      referenceCode: `// JavaScript: Reverse Singly Linked List In-Place O(N)
function reverseList(head) {
  let prev = null;
  let curr = head;

  while (curr !== null) {
    const nextTemp = curr.next; // Guard the rest of the list
    curr.next = prev;           // Reverse the pointer
    prev = curr;                // Move prev forward
    curr = nextTemp;            // Move curr forward
  }
  return prev; // New head of reversed list
}
`,
    },
  },

  "stk-lifo": {
    python: {
      starterCode: `# Complete the balanced parentheses checker in Python
def checkParentheses(s):
    stack = []
    for c in s:
        if c == "(":
            stack.append(c)
        elif c == ")":
            if not stack:
                return False
            stack.pop()
    return len(stack) == 0
`,
      referenceCode: `# Python: Balanced Parentheses with Stack (list) O(N)
def is_valid(s):
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}

    for c in s:
        if c in "([{":
            stack.append(c)  # O(1) Push
        else:
            if not stack or stack[-1] != pairs.get(c):
                return False
            stack.pop()      # O(1) Pop
    return len(stack) == 0
`,
    },
    javascript: {
      starterCode: `// Complete the balanced parentheses checker in JavaScript
function checkParentheses(s) {
  const stack = [];
  for (const c of s) {
    if (c === "(") stack.push(c);
    else if (c === ")") {
      if (stack.length === 0) return false;
      stack.pop();
    }
  }
  return stack.length === 0;
}
`,
      referenceCode: `// JavaScript: Balanced Parentheses with Stack (Array) O(N)
function isValid(s) {
  const stack = [];
  const pairs = { ")": "(", "]": "[", "}": "{" };

  for (const c of s) {
    if (c === "(" || c === "[" || c === "{") {
      stack.push(c); // O(1) Push
    } else {
      if (stack.length === 0 || stack[stack.length - 1] !== pairs[c]) {
        return false;
      }
      stack.pop(); // O(1) Pop
    }
  }
  return stack.length === 0;
}
`,
    },
  },

  "srt-binary-search": {
    python: {
      starterCode: `# Write Binary Search in Python
def findIndex(arr, target):
    low, high = 0, len(arr) - 1
    while low <= high:
        mid = low + (high - low) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1
`,
      referenceCode: `# Python: Logarithmic Binary Search O(log N)
def binary_search(arr, target):
    low, high = 0, len(arr) - 1

    while low <= high:
        mid = low + (high - low) // 2
        if arr[mid] == target:
            return mid          # Target found!
        elif arr[mid] < target:
            low = mid + 1       # Discard left half
        else:
            high = mid - 1      # Discard right half
    return -1  # Not found
`,
    },
    javascript: {
      starterCode: `// Write Binary Search in JavaScript
function findIndex(arr, target) {
  let low = 0;
  let high = arr.length - 1;
  while (low <= high) {
    const mid = low + Math.floor((high - low) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}
`,
      referenceCode: `// JavaScript: Logarithmic Binary Search O(log N)
function binarySearch(arr, target) {
  let low = 0;
  let high = arr.length - 1;

  while (low <= high) {
    const mid = low + Math.floor((high - low) / 2);
    if (arr[mid] === target) {
      return mid;         // Target found!
    } else if (arr[mid] < target) {
      low = mid + 1;      // Discard left half
    } else {
      high = mid - 1;     // Discard right half
    }
  }
  return -1; // Not found
}
`,
    },
  },

  "tre-structure-bst": {
    python: {
      starterCode: `# Complete search in a Binary Search Tree in Python
def findInBST(root, key):
    if root is None or root.val == key:
        return root
    if key < root.val:
        return findInBST(root.left, key)
    return findInBST(root.right, key)
`,
      referenceCode: `# Python: Binary Search Tree (BST) Search O(log N)
class TreeNode:
    def __init__(self, val, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

def search_bst(root, val):
    if root is None or root.val == val:
        return root  # Found or empty
    if val < root.val:
        return search_bst(root.left, val)   # Search left subtree
    return search_bst(root.right, val)      # Search right subtree
`,
    },
    javascript: {
      starterCode: `// Complete search in a Binary Search Tree in JavaScript
function findInBST(root, key) {
  if (!root || root.val === key) return root;
  if (key < root.val) return findInBST(root.left, key);
  return findInBST(root.right, key);
}
`,
      referenceCode: `// JavaScript: Binary Search Tree (BST) Search O(log N)
class TreeNode {
  constructor(val, left = null, right = null) {
    this.val = val;
    this.left = left;
    this.right = right;
  }
}

function searchBST(root, val) {
  if (root === null || root.val === val) {
    return root; // Found or empty
  }
  if (val < root.val) {
    return searchBST(root.left, val);  // Search left subtree
  }
  return searchBST(root.right, val);   // Search right subtree
}
`,
    },
  },

  "hsh-lookup-chaining": {
    python: {
      starterCode: `# Complete Two Sum using a Python dict (hash map)
def solveTwoSum(nums, target):
    seen = {}
    for i, num in enumerate(nums):
        diff = target - num
        if diff in seen:
            return [seen[diff], i]
        seen[num] = i
    return []
`,
      referenceCode: `# Python: Fast O(1) Hash Map with dict
def two_sum(nums, target):
    seen = {}  # Value -> Index map

    for i, num in enumerate(nums):
        complement = target - num
        if complement in seen:
            return [seen[complement], i]  # O(1) lookup!
        seen[num] = i
    return []
`,
    },
    javascript: {
      starterCode: `// Complete Two Sum using a Map in JavaScript
function solveTwoSum(nums, target) {
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const diff = target - nums[i];
    if (map.has(diff)) return [map.get(diff), i];
    map.set(nums[i], i);
  }
  return [];
}
`,
      referenceCode: `// JavaScript: Fast O(1) Hash Map with Map
function twoSum(nums, target) {
  const seen = new Map(); // Value -> Index map

  for (let i = 0; i < nums.length; i++) {
    const complement = target - nums[i];
    if (seen.has(complement)) {
      return [seen.get(complement), i]; // O(1) lookup!
    }
    seen.set(nums[i], i);
  }
  return [];
}
`,
    },
  },

  "grp-bfs-traversal": {
    python: {
      starterCode: `# Complete the BFS node count in Python
from collections import deque

def countVisited(start, graph):
    queue = deque([start])
    visited = {start}
    count = 0
    while queue:
        u = queue.popleft()
        count += 1
        for v in graph[u]:
            if v not in visited:
                visited.add(v)
                queue.append(v)
    return count
`,
      referenceCode: `# Python: Breadth-First Search (BFS) O(V + E)
from collections import deque

def bfs(start_node, adj):
    queue = deque([start_node])
    visited = {start_node}

    while queue:
        curr = queue.popleft()
        print("Visiting node:", curr)

        for neighbor in adj[curr]:
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append(neighbor)  # Enqueue next layer
`,
    },
    javascript: {
      starterCode: `// Complete the BFS node count in JavaScript
function countVisited(start, graph) {
  const queue = [start];
  const visited = new Set([start]);
  let count = 0;
  while (queue.length > 0) {
    const u = queue.shift();
    count++;
    for (const v of graph[u]) {
      if (!visited.has(v)) {
        visited.add(v);
        queue.push(v);
      }
    }
  }
  return count;
}
`,
      referenceCode: `// JavaScript: Breadth-First Search (BFS) O(V + E)
function bfs(startNode, adj) {
  const queue = [startNode];
  const visited = new Set([startNode]);

  while (queue.length > 0) {
    const curr = queue.shift();
    console.log("Visiting node:", curr);

    for (const neighbor of adj[curr]) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor); // Enqueue next layer
      }
    }
  }
}
`,
    },
  },

  "dyn-fib-memo": {
    python: {
      starterCode: `# Write Fibonacci using bottom-up tabulation in Python
def fib(n):
    if n <= 1:
        return n
    dp = [0] * (n + 1)
    dp[1] = 1
    for i in range(2, n + 1):
        dp[i] = dp[i - 1] + dp[i - 2]
    return dp[n]
`,
      referenceCode: `# Python: Dynamic Programming Bottom-Up Tabulation O(N)
def fibonacci_dp(n):
    if n <= 1:
        return n

    # Linear DP table avoiding exponential O(2^N) recursion
    dp = [0] * (n + 1)
    dp[0], dp[1] = 0, 1

    for i in range(2, n + 1):
        dp[i] = dp[i - 1] + dp[i - 2]  # O(1) table lookup
    return dp[n]
`,
    },
    javascript: {
      starterCode: `// Write Fibonacci using bottom-up tabulation in JavaScript
function fib(n) {
  if (n <= 1) return n;
  const dp = new Array(n + 1).fill(0);
  dp[0] = 0;
  dp[1] = 1;
  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1] + dp[i - 2];
  }
  return dp[n];
}
`,
      referenceCode: `// JavaScript: Dynamic Programming Bottom-Up Tabulation O(N)
function fibonacciDP(n) {
  if (n <= 1) return n;

  // Linear DP table avoiding exponential O(2^N) recursion
  const dp = new Array(n + 1).fill(0);
  dp[0] = 0;
  dp[1] = 1;

  for (let i = 2; i <= n; i++) {
    dp[i] = dp[i - 1] + dp[i - 2]; // O(1) table lookup
  }
  return dp[n];
}
`,
    },
  },
};

export function getAlgorithmLanguageMeta(language = "cpp") {
  return ALGO_LANGUAGES.find((item) => item.id === language) || ALGO_LANGUAGES[0];
}

export function getAlgorithmLessonCode(lesson, language = "cpp") {
  const meta = getAlgorithmLanguageMeta(language);
  const alt = lesson?.id ? ALGO_MULTI_LANG[lesson.id]?.[meta.id] : null;
  if (alt) {
    return {
      starterCode: alt.starterCode,
      referenceCode: alt.referenceCode,
      language: meta.id,
      label: meta.label,
      title: meta.title,
      monaco: meta.monaco,
    };
  }
  return {
    starterCode: lesson?.starterCode || "",
    referenceCode: lesson?.cppCode || "",
    language: meta.id,
    label: meta.label,
    title: meta.title,
    monaco: meta.monaco,
  };
}
