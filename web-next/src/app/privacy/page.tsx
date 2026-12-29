import Link from "next/link";
import { pageSeo } from "@/lib/seoMetadata";

export const metadata = pageSeo({
  title: "سياسة الخصوصية - موقع الشغل",
  description: "سياسة الخصوصية الخاصة بموقع الشغل وكيفية التعامل مع بياناتك.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <div dir="rtl" style={{ maxWidth: 820, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 24, marginBottom: 20 }}>سياسة الخصوصية</h1>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        آخر تحديث: ٢٦ ديسمبر ٢٠٢٦
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        نحترم خصوصيتك في موقع «الشغل» (elshoghl.com). توضح هذه السياسة البيانات التي نجمعها، وكيف نستخدمها، ومن يطّلع عليها، وحقوقك فيها. باستخدامك للموقع فإنك توافق على ما ورد في هذه السياسة.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١. البيانات التي نجمعها</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات الحساب:</strong> الاسم، والبريد الإلكتروني أو رقم الهاتف، ونوع الحساب (باحث عن عمل أو صاحب عمل)، وطريقة التسجيل (Google أو البريد الإلكتروني أو الهاتف).
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات الباحث عن عمل:</strong> المسمى الوظيفي، والمحافظة والمدينة، وسنوات الخبرة، والخبرات السابقة، والمؤهل الدراسي، والمهارات واللغات، والنبذة الشخصية، والصورة الشخصية إن أضفتها، وملف السيرة الذاتية إن رفعته، والبيانات الاختيارية مثل الراتب المتوقع والموقف من التجنيد ورخصة القيادة، وبيانات السيرة الذاتية بالإنجليزية إن أضفتها.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات صاحب العمل:</strong> اسم المنشأة، والشعار، والمجال، والعنوان، وبيانات التواصل، وروابط الشركة، والوظائف المنشورة.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات التقديم:</strong> الوظائف التي تقدمت إليها، وإجاباتك على أسئلة الفرز إن وُجدت، وحالة طلبك.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات الاستخدام:</strong> عند زيارة الموقع تُجمع تلقائيًا بيانات مثل عنوان IP، ونوع الجهاز والمتصفح، والصفحات التي زرتها، وعبر ملفات تعريف الارتباط (الكوكيز) وتقنيات مشابهة. كما نسجل أعدادًا إجمالية لمشاهدات الوظائف وتحميل الملفات دون ربطها بهويتك، وسجلات الأخطاء التقنية التي قد تتضمن معرف حسابك ونوع المتصفح.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٢. كيف نستخدم بياناتك</h2>
      <ul style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20, paddingInlineStart: 20 }}>
        <li>تشغيل حسابك وعرض الوظائف وتمكينك من التقديم أو النشر.</li>
        <li>إيصال طلبك وبياناتك إلى صاحب العمل الذي تقدمت إلى وظيفته.</li>
        <li>إرسال الإشعارات والرسائل المتعلقة بحسابك، مثل حالة الطلب، والدعوات للتقديم، وملخص المتقدمين، وتنبيهات انتهاء الوظائف.</li>
        <li>تحسين الموقع وقياس استخدامه وإصلاح الأخطاء.</li>
        <li>عرض الإعلانات وقياس أداء حملاتنا الإعلانية.</li>
        <li>حماية الموقع ومنع إساءة الاستخدام والاحتيال.</li>
      </ul>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٣. من يطّلع على بياناتك</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>ظهور ملفك للباحث عن عمل:</strong> يكون ملفك الشخصي ظاهرًا افتراضيًا عند إنشاء الحساب، ليتمكن أصحاب العمل من العثور عليك ودعوتك للتقديم. ويمكن لأصحاب العمل المسجلين على الموقع رؤية بيانات الملف الظاهر، بما فيها البيانات الاختيارية التي تضيفها، عدا رقم الهاتف والبريد الإلكتروني وملف السيرة الذاتية. ويمكنك إيقاف ظهور ملفك في أي وقت من تبويب «الخصوصية» في حسابك. إذا فتحت صفحة وظيفة تتيح التواصل المباشر وأنت مسجّل الدخول، وكان ملفك ظاهرًا، يظهر اسمك وملفك لصاحب الوظيفة ضمن قائمة من اطّلعوا عليها، دون رقم هاتفك أو بريدك الإلكتروني.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>بيانات التواصل والسيرة الذاتية:</strong> رقم الهاتف والبريد الإلكتروني وملف السيرة الذاتية محفوظة بشكل منفصل، ولا نعرضها في الموقع إلا لصاحب العمل الذي تقدمت إلى وظيفته، أو عند الكشف عن بيانات التواصل وفق آلية الموقع، ونحتفظ بسجل لعمليات الكشف هذه.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>صاحب العمل:</strong> تظهر الوظائف المنشورة واسم المنشأة للجميع، ما لم يختر صاحب العمل إخفاء اسم المنشأة من صفحات الموقع.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>مقدمو الخدمات:</strong> نستعين بمقدمي خدمات لتشغيل الموقع، وهم مذكورون في القسم التالي.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        <strong>الجهات الرسمية:</strong> قد نفصح عن البيانات إذا طُلب ذلك بموجب القانون أو بأمر من جهة مختصة.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        لا نبيع بياناتك الشخصية لأي جهة.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٤. مقدمو الخدمات</h2>
      <div style={tableWrapStyle}>
        <table style={tableStyle}>
          <thead>
            <tr>
              <th scope="col" style={headCellStyle}>الخدمة</th>
              <th scope="col" style={headCellStyle}>الغرض</th>
              <th scope="col" style={headCellStyle}>البيانات</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={cellStyle}>Google Firebase وGoogle Cloud</td>
              <td style={cellStyle}>تسجيل الدخول، وقاعدة البيانات، وتخزين الملفات، والإشعارات، ومعالجة الطلبات على خوادم في الولايات المتحدة</td>
              <td style={cellStyle}>بيانات الحساب والملف والوظائف والملفات المرفوعة</td>
            </tr>
            <tr>
              <td style={cellStyle}>Google reCAPTCHA</td>
              <td style={cellStyle}>التحقق عند التسجيل برقم الهاتف ومنع الحسابات الوهمية</td>
              <td style={cellStyle}>عنوان IP وبيانات الجهاز</td>
            </tr>
            <tr>
              <td style={cellStyle}>Vercel</td>
              <td style={cellStyle}>استضافة الموقع وإحصاءات الزيارات</td>
              <td style={cellStyle}>عنوان IP وبيانات الزيارة، وأحداث عامة دون أسماء مثل اكتمال التسجيل</td>
            </tr>
            <tr>
              <td style={cellStyle}>Google Analytics</td>
              <td style={cellStyle}>قياس استخدام الموقع</td>
              <td style={cellStyle}>عنوان IP وبيانات الجهاز والكوكيز والصفحات</td>
            </tr>
            <tr>
              <td style={cellStyle}>Google AdSense</td>
              <td style={cellStyle}>عرض الإعلانات</td>
              <td style={cellStyle}>عنوان IP وبيانات الجهاز والكوكيز</td>
            </tr>
            <tr>
              <td style={cellStyle}>Meta (فيسبوك) Pixel</td>
              <td style={cellStyle}>قياس أداء إعلاناتنا على فيسبوك وإنستجرام</td>
              <td style={cellStyle}>عنوان IP وبيانات الجهاز والكوكيز والصفحات وأحداث التسجيل، مثل نوع الحساب واكتمال التسجيل</td>
            </tr>
            <tr>
              <td style={cellStyle}>Resend</td>
              <td style={cellStyle}>إرسال رسائل البريد الإلكتروني</td>
              <td style={cellStyle}>البريد الإلكتروني والاسم ومحتوى الرسالة</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٥. الإعلانات وملفات تعريف الارتباط</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        نعرض إعلانات من Google AdSense. تستخدم Google وشركاؤها ملفات تعريف الارتباط لعرض إعلانات بناءً على زياراتك السابقة لهذا الموقع أو لمواقع أخرى. يمكنك إيقاف الإعلانات المخصّصة من <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" style={{ color: "#14213D" }}>إعدادات الإعلانات في Google</a>، ومعرفة المزيد عن <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" style={{ color: "#14213D" }}>كيفية استخدام Google للبيانات في المواقع الشريكة</a>.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        كما نستخدم Meta Pixel لقياس فعالية إعلاناتنا، ويمكنك التحكم في الإعلانات التي تظهر لك من <a href="https://www.facebook.com/adpreferences" target="_blank" rel="noopener noreferrer" style={{ color: "#14213D" }}>إعدادات الإعلانات في Meta</a>.
      </p>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        ويمكنك أيضًا حذف ملفات تعريف الارتباط أو حظرها من إعدادات متصفحك، مع العلم أن ذلك قد يؤثر على بعض وظائف الموقع.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٦. نقل البيانات خارج مصر</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        تُخزَّن بياناتك وتُعالَج على خوادم مقدمي الخدمات المذكورين، وقد يكون بعضها خارج مصر، ومنها الولايات المتحدة. ونعتمد على مقدمي خدمات يطبقون معايير حماية معترفًا بها.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٧. الرسائل والإشعارات</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        نرسل رسائل البريد الإلكتروني والإشعارات المرتبطة بحسابك واستخدامك للموقع. ويمكنك إيقاف إشعارات المتصفح أو الهاتف من إعدادات جهازك، والتواصل معنا لإيقاف الرسائل غير الأساسية.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٨. الاحتفاظ بالبيانات وحذفها</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        نحتفظ ببياناتك طوال فترة وجود حسابك. ويمكنك طلب حذف حسابك وبياناتك بالتواصل معنا عبر البيانات الواردة في آخر هذه السياسة، وننفذ الطلب خلال ٣٠ يومًا، إلا ما يلزمنا القانون بالاحتفاظ به. وقد تبقى الأعداد الإجمالية المجهولة الهوية، مثل عدد مشاهدات وظيفة، بعد الحذف.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>٩. حقوقك</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        وفقًا لقانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠، يحق لك:
      </p>
      <ul style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20, paddingInlineStart: 20 }}>
        <li>معرفة البيانات التي نحتفظ بها عنك والحصول على نسخة منها.</li>
        <li>تصحيح بياناتك أو تحديثها، ويمكنك فعل ذلك مباشرة من حسابك.</li>
        <li>طلب حذف بياناتك.</li>
        <li>إيقاف ظهور ملفك الشخصي، أو سحب موافقتك على معالجة بياناتك في أي وقت.</li>
      </ul>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        ولممارسة أي من هذه الحقوق، تواصل معنا عبر البيانات الواردة في آخر هذه السياسة.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١٠. أمان البيانات</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        نستخدم وسائل تقنية لحماية بياناتك، منها الاتصال المشفر (HTTPS)، وقواعد صلاحيات تحدد من يمكنه قراءة كل نوع من البيانات، وحفظ بيانات التواصل بشكل منفصل. ومع ذلك، لا توجد وسيلة نقل أو تخزين على الإنترنت آمنة بنسبة كاملة.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١١. الروابط الخارجية</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        قد يحتوي الموقع على روابط لمواقع أو خدمات أخرى، مثل واتساب وفيسبوك، ولا نتحمل مسؤولية ممارسات الخصوصية في تلك المواقع.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١٢. الأطفال</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        الموقع غير موجّه للأطفال، ولا نجمع عن قصد بيانات من هم دون السن القانونية للعمل.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١٣. التعديلات على هذه السياسة</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        قد نحدّث هذه السياسة من وقت لآخر، ونوضح تاريخ آخر تحديث في أعلى الصفحة. ونوصي بمراجعتها دوريًا.
      </p>

      <h2 style={{ fontSize: 16, marginBottom: 8 }}>١٤. التواصل معنا</h2>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        لأي استفسار أو طلب يتعلق بخصوصيتك:
      </p>
      <ul style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20, paddingInlineStart: 20 }}>
        <li>البريد الإلكتروني: elshoghl27@gmail.com</li>
        <li>أو من خلال صفحة <Link href="/contact" style={{ color: "#14213D" }}>تواصل معنا</Link></li>
      </ul>
      <p style={{ color: "#4A5568", fontSize: 14, lineHeight: 1.8, marginBottom: 20 }}>
        فريق الشغل
        <br />
        elshoghl.com
      </p>
    </div>
  );
}

// نفس شكل جداول المقالات (lib/articleMarkdown.tsx) بحجم خط الصفحة
const tableWrapStyle: React.CSSProperties = { overflowX: "auto", marginBottom: 20 };
const tableStyle: React.CSSProperties = { width: "100%", borderCollapse: "collapse", fontSize: 14, color: "#4A5568", lineHeight: 1.7 };
const cellStyle: React.CSSProperties = { border: "1px solid #14213D26", padding: "8px 10px", textAlign: "start", verticalAlign: "top" };
const headCellStyle: React.CSSProperties = { ...cellStyle, background: "#14213D12", color: "#14213D", fontWeight: 700 };
