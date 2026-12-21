import type { JobDescription } from "./types";

export const jobDescription: JobDescription = {
  slug: "payroll-specialist",
  title: "الوصف الوظيفي لأخصائي المرتبات: المهام والمسؤوليات ومؤشرات الأداء",
  description: "وصف وظيفي جاهز لأخصائي المرتبات (Payroll)، يشمل حساب المرتبات من الإجمالي إلى الصافي والتأمينات وضريبة كسب العمل والاستقطاعات، مع المهام بنسب الوقت ومؤشرات الأداء والمؤهلات والجدارات وأسئلة المقابلة، جاهز للتحميل كملف Word.",
  department: "الموارد البشرية",
  date: "2026-11-28",
  updatedAt: "2026-12-21",
  relatedArticles: ["hr-interview-questions", "overtime-pay-egypt-labor-law", "social-insurance-rights"],
  body: `
أخصائي المرتبات هو المسؤول عن أن يحصل كل موظف على مرتبه الصحيح في موعده: يجمع بيانات الحضور والإجازات والساعات الإضافية والجزاءات، ويحسب المرتب من الإجمالي إلى الصافي، ويطبق التأمينات الاجتماعية وضريبة كسب العمل، ويعد كشوف التحويل للبنك، ويسلم القيود للحسابات. ولا توجد وظيفة يشعر بأخطائها كل الموظفين في اليوم نفسه مثل هذه الوظيفة، ولذلك تُقاس أولًا بالدقة والالتزام بالموعد. ستجد أدناه وصفًا وظيفيًا كاملًا جاهزًا للتعديل، مع شرح لدورة المرتبات الشهرية.

## دورة المرتبات الشهرية

1. **إقفال المدخلات:** في موعد ثابت كل شهر، تُجمع بيانات الحضور والغياب والإجازات والساعات الإضافية والجزاءات والسلف، ولا يُقبل تعديل بعده إلا في الشهر التالي.
2. **التحديثات:** الموظفون الجدد، ومن تركوا العمل، والزيادات والترقيات، وأي تغيير في البدلات.
3. **الحساب:** من الإجمالي إلى الصافي لكل موظف.
4. **المراجعة:** مقارنة إجمالي المرتبات بالشهر السابق، وتفسير كل فرق كبير قبل الاعتماد.
5. **الاعتماد والصرف:** بعد اعتماد الإدارة، تُرسل كشوف التحويل للبنك وتُسلم مفردات المرتب للموظفين.
6. **ما بعد الصرف:** قيود المرتبات للحسابات، وسداد التأمينات والضرائب في مواعيدها.

## من الإجمالي إلى الصافي

يُحسب صافي المرتب عادة بخصم ما يلي من الإجمالي:

- **حصة الموظف في التأمينات الاجتماعية:** 11% من الأجر التأميني، بينما يتحمل صاحب العمل 18.75%، وتصبح النسبتان 11.5% و19.25% اعتبارًا من يناير 2027.
- **ضريبة كسب العمل:** حسب الشرائح بعد الإعفاء الشخصي.
- **الاستقطاعات الأخرى:** مثل الغياب، والجزاءات، وأقساط السلف.

ويضع قانون العمل رقم 14 لسنة 2025 حدودًا لبعض هذه الاستقطاعات، فلا يجوز أن يزيد ما يقتطعه صاحب العمل من الأجر لاسترداد ما أقرضه للعامل على 10% من الأجر (مادة 113)، ولا يزيد الخصم كجزاء عن المخالفة الواحدة على أجر خمسة أيام (مادة 143). وإذا كانت المنشأة تتفق مع الموظفين على صافٍ محدد وتتحمل عنهم الضريبة، فيجب حساب الإجمالي الذي ينتج عنه هذا الصافي، لأن الضريبة التي تتحملها المنشأة تُعد هي نفسها جزءًا من دخل الموظف الخاضع للضريبة. ولتجربة الحساب على مرتبات مختلفة، استخدم [حاسبة المرتب](/tools/salary-calculator).

## مؤشرات الأداء الأهم في هذه الوظيفة

- **دقة المرتبات:** عدد الموظفين الذين احتاج مرتبهم تصحيحًا بعد الصرف ÷ إجمالي الموظفين. فإذا صُرفت مرتبات 150 موظفًا واحتاج 3 منهم تصحيحًا، تكون نسبة الخطأ 2%، والمستهدف أقل من ذلك بكثير.
- **الالتزام بموعد الصرف:** صرف المرتبات في اليوم المحدد كل شهر دون تأخير.
- **سداد الالتزامات:** سداد التأمينات والضرائب المستقطعة في مواعيدها دون غرامات.
- **الرد على استفسارات الموظفين:** المدة اللازمة للرد على أي استفسار عن مفردات المرتب.

## كيف تستخدم هذا الوصف؟

1. **حدد عدد الموظفين ومواقع العمل:** فمرتبات 50 موظفًا في مكان واحد تختلف عن 500 في عدة فروع.
2. **حدد مصدر بيانات الحضور:** ماكينة بصمة، أو كشوف يدوية، أو نظام إلكتروني. ويمكنك البدء بـ[ملف الحضور والمرتبات](/tools/payroll-attendance.xlsx) الجاهز.
3. **حدد علاقة الوظيفة بالحسابات:** من يعد القيود، ومن يسدد التأمينات والضرائب.
4. **أرفقه بعقد العمل:** مع إقرار بالسرية، لأن الوظيفة تطلع على مرتبات الجميع.

ولشرح كل جزء من البطاقة، راجع [نموذج الوصف الوظيفي وطريقة كتابته](/hr-templates/job-description). ولوصف الوظيفة الأشمل في الموارد البشرية، راجع [الوصف الوظيفي لأخصائي الموارد البشرية](/job-descriptions/hr-specialist).

وعند تسجيل الموظفين الجدد في التأمينات، تجد كود كل مهنة في المنظومة الجديدة في [أداة أكواد المهن في التأمينات](/tools/insurance-occupation-codes).

## النسخة الإنجليزية من الوصف الوظيفي (Payroll Specialist Job Description)

تكتب كثير من الشركات، خاصة الشركات متعددة الجنسيات والشركات التي تستخدم أنظمة موارد بشرية باللغة الإنجليزية، الأوصاف الوظيفية وإعلانات التوظيف بالإنجليزية. لذلك تجد أسفل البطاقة العربية نسخة إنجليزية من الوصف الوظيفي لوظيفة أخصائي المرتبات (Payroll Specialist) بنفس البنود والجداول، يمكن نسخها أو طباعتها أو تحميلها بصيغة Word، واستخدامها في إعلان الوظيفة أو في ملف الموظف.

## أسئلة مقترحة لمقابلة المرشحين

- احسب صافي مرتب موظف إجماليه 15,000 جنيه وأجره التأميني 10,000 جنيه، واشرح خطواتك.
- موظف متفق معه على صافٍ ثابت، كيف تحسب الضريبة التي تتحملها الشركة؟
- مدير طلب إضافة ساعات إضافية لموظف بعد إقفال المدخلات، كيف تتصرف؟
- إجمالي المرتبات هذا الشهر أعلى من الشهر السابق بـ 8%، كيف تراجع السبب قبل الاعتماد؟
- كيف تحسب الساعات الإضافية الليلية لموظف بالأجر الشهري؟

وللمرشحين: تجد هذه الأسئلة وأمثلة الإجابات في [دليل أسئلة انترفيو HR](/articles/hr-interview-questions).

هذا الوصف مثال للتوعية العامة وليس استشارة قانونية أو ضريبية، ويمكن تعديله بما يناسب حجم المنشأة.

**المصدر:** [نص قانون العمل رقم 14 لسنة 2025 – منشورات قانونية](https://manshurat.org/node/76602)
`,
  template: `بطاقة الوصف الوظيفي: أخصائي المرتبات

البيانات الأساسية
| المسمى الوظيفي | أخصائي مرتبات | الكود الوظيفي | [الكود إن وجد] |
| الإدارة | الموارد البشرية | القسم | المرتبات |
| المستوى الوظيفي | أخصائي | مكان العمل | [المكان] |
| تاريخ الإصدار | [التاريخ] | رقم الإصدار | [الرقم] |

التبعية الإدارية
| المدير المباشر | مدير الموارد البشرية، أو المدير المالي في بعض المنشآت |
| الوظائف التابعة له | لا يوجد |
| ينوب عنه في غيابه | أخصائي موارد بشرية يحدده المدير المباشر |
| ينوب هو عن | أخصائي شئون العاملين في إجراءات التأمينات عند غيابه |

علاقات العمل
| النوع | الجهة | الغرض من التعامل |
|---|---|---|
| داخلية | مديرو الإدارات | استلام بيانات الساعات الإضافية والجزاءات والإجازات |
| داخلية | الحسابات | تسليم قيود المرتبات ومتابعة سداد التأمينات والضرائب |
| خارجية | البنك | كشوف تحويل المرتبات |
| خارجية | التأمينات الاجتماعية ومصلحة الضرائب | التأمينات الشهرية والضرائب المستقطعة |

الهدف العام من الوظيفة: حساب مرتبات الموظفين وصرفها بدقة وفي موعدها، وتطبيق التأمينات والضرائب والاستقطاعات وفق القانون ولائحة المنشأة، مع الحفاظ على سرية بيانات المرتبات.

الواجبات والمسؤوليات
| م | الواجب أو المسؤولية | النسبة التقريبية من الوقت |
|---|---|---|
| 1 | يجمع ويراجع مدخلات المرتبات الشهرية: الحضور والإجازات والإضافي والجزاءات والسلف | 25% |
| 2 | يحسب المرتبات من الإجمالي إلى الصافي، ويطبق التأمينات وضريبة كسب العمل | 30% |
| 3 | يراجع كشف المرتبات مع الشهر السابق ويفسر الفروق قبل الاعتماد | 10% |
| 4 | يعد كشوف التحويل للبنك ومفردات المرتب للموظفين، ويسلم القيود للحسابات | 15% |
| 5 | يحدث بيانات الموظفين في نظام المرتبات ويرد على استفساراتهم عن مرتباتهم | 15% |
| 6 | أي مهام أخرى مرتبطة بطبيعة الوظيفة يكلفه بها المدير المباشر | 5% |

مؤشرات قياس الأداء
| المؤشر | المستهدف |
|---|---|
| نسبة المرتبات التي احتاجت تصحيحًا بعد الصرف | [مثال: أقل من 0.5%] |
| صرف المرتبات في الموعد | [مثال: 100% في اليوم المحدد] |
| غرامات التأمينات أو الضرائب بسبب التأخير | [مثال: صفر] |

متطلبات الوظيفة
| البند | الحد الأدنى | المفضل |
|---|---|---|
| المؤهل | بكالوريوس تجارة | بكالوريوس تجارة مع دبلومة موارد بشرية |
| سنوات الخبرة | سنتان في المرتبات أو الحسابات | من 3 إلى 5 سنوات في المرتبات |
| اللغات | العربية | الإنجليزية بمستوى متوسط |
| الحاسب الآلي | Excel متقدم | برنامج مرتبات أو نظام موارد بشرية |
| رخص أو شهادات | لا يوجد | دورة في التأمينات الاجتماعية وضريبة كسب العمل |

الجدارات المطلوبة
| النوع | الجدارة | المستوى المطلوب (أساسي / متوسط / متقدم) |
|---|---|---|
| جوهرية | الحفاظ على سرية البيانات | متقدم |
| جوهرية | الدقة والالتزام بالمواعيد | متقدم |
| فنية | التأمينات الاجتماعية وضريبة كسب العمل | متقدم |
| فنية | Excel والمعادلات المرتبطة بالمرتبات | متقدم |
| إدارية | التعامل مع استفسارات الموظفين بهدوء ووضوح | متوسط |

بيئة العمل: (✓) مكتبي   ( ) ميداني   ( ) مصنع أو موقع عمل   ( ) نظام ورديات
ظروف خاصة: ضغط عمل كبير في الأيام السابقة لموعد صرف المرتبات
الصلاحيات: حساب المرتبات وإعداد الكشوف، ولا يعتمد الصرف أو يعدل أجر أي موظف دون قرار معتمد

الاعتمادات
|  | الاسم | التوقيع | التاريخ |
|---|---|---|---|
| شاغل الوظيفة (بالعلم) | [الاسم] |  |  |
| المدير المباشر | [الاسم] |  |  |
| مدير الإدارة | [الاسم] |  |  |
| الموارد البشرية | [الاسم] |  |  |`,
  templateEn: `JOB DESCRIPTION CARD: PAYROLL SPECIALIST

Basic Information
| Job Title | Payroll Specialist | Job Code | [Code, if any] |
| Department | Human Resources | Section | Payroll |
| Job Level | Specialist | Work Location | [Location] |
| Issue Date | [Date] | Version No. | [Number] |

Reporting Lines
| Direct Manager | HR Manager, or Finance Manager in some companies |
| Direct Reports | None |
| Backup During Absence | An HR Specialist assigned by the direct manager |
| Acts as Backup For | Personnel Affairs Specialist in social insurance procedures during absence |

Working Relationships
| Type | Party | Purpose |
|---|---|---|
| Internal | Department Managers | Receive overtime, penalty and leave data |
| Internal | Accounts | Submit payroll entries and follow up on social insurance and tax payments |
| External | Bank | Salary transfer sheets |
| External | Social Insurance and Tax Authority | Monthly social insurance contributions and withheld taxes |

Job Purpose: Calculate and pay employees' salaries accurately and on time, and apply social insurance, taxes and deductions in line with the law and company regulations, while maintaining the confidentiality of payroll data.

Duties and Responsibilities
| No. | Duty or Responsibility | Approx. % of Time |
|---|---|---|
| 1 | Collects and reviews monthly payroll inputs: attendance, leave, overtime, penalties and advances | 25% |
| 2 | Calculates salaries from gross to net, applying social insurance and salary income tax | 30% |
| 3 | Compares the payroll sheet with the previous month and explains variances before approval | 10% |
| 4 | Prepares bank transfer sheets and employee payslips, and submits payroll entries to Accounts | 15% |
| 5 | Updates employee data in the payroll system and answers employees' payroll inquiries | 15% |
| 6 | Any other job-related tasks assigned by the direct manager | 5% |

Key Performance Indicators
| Indicator | Target |
|---|---|
| Salaries requiring correction after payment | [e.g. less than 0.5%] |
| Salaries paid on time | [e.g. 100% on the scheduled day] |
| Social insurance or tax penalties due to delay | [e.g. zero] |

Job Requirements
| Item | Minimum | Preferred |
|---|---|---|
| Education | Bachelor of Commerce | Bachelor of Commerce with an HR diploma |
| Experience | 2 years in payroll or accounting | 3 to 5 years in payroll |
| Languages | Arabic | English, intermediate level |
| Computer Skills | Advanced Excel | A payroll or HR system |
| Licenses or Certificates | None | A course in social insurance and salary income tax |

Required Competencies
| Type | Competency | Required Level (Basic / Intermediate / Advanced) |
|---|---|---|
| Core | Data confidentiality | Advanced |
| Core | Accuracy and meeting deadlines | Advanced |
| Technical | Social insurance and salary income tax | Advanced |
| Technical | Excel and payroll formulas | Advanced |
| Managerial | Handling employee inquiries calmly and clearly | Intermediate |

Work Environment: (✓) Office   ( ) Field   ( ) Factory or worksite   ( ) Shift work
Special Conditions: Heavy workload in the days before the payroll date
Authority: Calculates salaries and prepares payroll sheets; does not approve payment or change any employee's pay without an approved decision

Approvals
|  | Name | Signature | Date |
|---|---|---|---|
| Job Holder (acknowledged) | [Name] |  |  |
| Direct Manager | [Name] |  |  |
| Department Manager | [Name] |  |  |
| Human Resources | [Name] |  |  |`,
};
