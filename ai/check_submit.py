from typing import Annotated, Sequence, TypedDict, Literal, List , Dict , Any , operator
from langchain_core.messages import RemoveMessage, BaseMessage, HumanMessage, AIMessage, ToolMessage, SystemMessage
from langchain_core.tools import tool
from langgraph.graph.message import add_messages
from langgraph.graph import StateGraph, END, START, MessagesState
from langgraph.prebuilt import ToolNode
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.runnables import Runnable
from pydantic import BaseModel, Field
import os

# 1. إضافة "Compilation Error" إلى الـ Literal
class SimpleSubmissionResult(BaseModel):
    verdict: Literal["Accepted", "Wrong Answer", "Time Limit Exceeded", "Memory Limit Exceeded", "Run Time Error", "Compilation Error"] = Field(
        description="Final verdict for the student's code submission."
    )
    failed_scenario: str = Field(
        description="If the solution is wrong or fails to compile, briefly describe the error or failing input. If Accepted, write 'None'."
    )
    feedback_en: str = Field(
        description="Clear, concise English feedback tailored to the student's code and how well it matches the required problem, challenge, or lesson. If Accepted, briefly explain why it satisfies the task (plus one short improvement tip if helpful). If not Accepted, explain the cause or bug without giving away the full solution code."
    )
    feedback_ar: str = Field(
        description="Same clear, concise feedback in Arabic tailored to the student's code and how well it matches the required problem, challenge, or lesson, without giving away the full solution code."
    )

# 2. دالة التقييم بعد التعديل
def simple_ai_judge(problem_text: str, student_code: str, expected_language: str | None = None) -> dict:
    judge_llm = ChatGoogleGenerativeAI(
        # The previous hardcoded key was revoked by Google as leaked (403); set GEMINI_API_KEY instead.
        model=os.environ.get("GEMINI_TEXT_MODEL", "models/gemini-3.8-flash"),
        google_api_key=os.environ.get("GEMINI_API_KEY"),
        temperature=0.1
    ).with_structured_output(SimpleSubmissionResult)

    lang_rule = ""
    lang_label = (expected_language or "").strip()
    if lang_label:
        lang_rule = f"""
    SELECTED LANGUAGE CHECK (STRICT — REQUIRED LANGUAGE: {lang_label}):
    - The student selected **{lang_label}** in the editor.
    - Verify the student's code is actually written in **{lang_label}** (not another programming language such as C++ vs Python vs JavaScript).
    - If NO `AUTHORITATIVE JUDGE VERDICT` is provided and the code is clearly written in a different language than **{lang_label}**, return verdict 'Compilation Error' and clearly explain in `failed_scenario`, `feedback_en`, and `feedback_ar` which language was expected ({lang_label}) and what language the code appears to use.
    - If `AUTHORITATIVE JUDGE VERDICT` IS provided, keep that exact verdict (never override it), and explicitly note in `feedback_en` and `feedback_ar` if the code does not match **{lang_label}**.
    - Tailor all terminology, syntax advice, and error explanations specifically to **{lang_label}**.
    """

    system_prompt = f"""
    You are an automated Programming Judge and Tutor for students.
    You will receive a Problem / Challenge / Lesson Statement and a Student's Code submission (in HTML, CSS, JavaScript, React/JSX, Python, C++, etc.).

    AUTHORITATIVE VERDICT RULE:
    If the problem statement includes `AUTHORITATIVE JUDGE VERDICT: <verdict>`, that verdict came from real code execution/tests. You MUST return that exact verdict and NEVER override it. Write helpful `feedback_en` and `feedback_ar` explaining how the student's code matches the requirements and why it received that verdict (based only on the code, task, and any provided public error/output — never invent hidden tests).
    {lang_rule}
    When NO `AUTHORITATIVE JUDGE VERDICT` is provided:
    1. CRITICAL - STEP 1 (LANGUAGE + SYNTAX / COMPILATION CHECK):
       Check the language matches if a required language is specified, then inspect the student's code strictly for syntax errors (e.g., stray punctuation, missing semicolons `;` in C++, bad indentation or missing `:` in Python, unmatched brackets `{{ }}` or `( )`, invalid tags/syntax, typos in keywords). If you find ANY syntax error or language mismatch, immediately return verdict 'Compilation Error' with a clear explanation in `failed_scenario`, `feedback_en`, and `feedback_ar`.
    2. Check for runtime errors (division by zero, out-of-bounds access, null/undefined errors, unhandled exceptions) -> 'Run Time Error'.
    3. Analyze Time Complexity against constraints / infinite loops -> 'Time Limit Exceeded'.
    4. Analyze Space Complexity -> 'Memory Limit Exceeded'.
    5. Trace logic and check every requirement of the problem/lesson/challenge -> if incorrect or incomplete, return 'Wrong Answer'.
    6. If all checks pass -> return 'Accepted'.

    BILINGUAL FEEDBACK RULE (ALWAYS):
    - ALWAYS fill BOTH `feedback_en` (concise English) AND `feedback_ar` (concise Arabic), whether the verdict is Accepted or an error.
    - Tailor the feedback specifically to the student's actual code, the selected language (if specified), and the required task.
    - Never give away the full solution code on a failed submission.
    """

    expected_lang_block = f"\n    === SELECTED LANGUAGE ===\n    {lang_label}\n" if lang_label else ""
    user_prompt = f"""
    === PROBLEM STATEMENT ===
    {problem_text}
    {expected_lang_block}
    === STUDENT CODE ===
    {student_code}
    """
    
    response = judge_llm.invoke([
        SystemMessage(content=system_prompt),
        HumanMessage(content=user_prompt)
    ])
    
    return response.model_dump()
