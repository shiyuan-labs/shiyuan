import { Link, useParams } from 'react-router-dom';
import './LegalPage.css';
import { useSeo } from '../shared/seo/seoStore';
import { useSiteSettings } from '../entities/seo/api';

type Section = { heading: string; paragraphs: string[] };
type Contact = { label: string; email: string };
type LegalPageContent = {
  title: string;
  intro: string;
  sections: Section[];
  contacts?: Contact[];
};

const CONTACT_EMAIL = 'support@src.best';
const COPYRIGHT_EMAIL = 'copyright@src.best';

const PAGES: Record<string, LegalPageContent> = {
  about: {
    title: '关于拾源',
    intro: '拾源 SRC.BEST 是面向站长与独立开发者的数字资源整理与交付站。',
    sections: [
      { heading: '我们做什么', paragraphs: ['整理可交付的源码、服务端、建站方案与教程，提供资源信息展示、订单交付与售后协调服务。', '资源以网盘链接等方式交付，购买后可在「已购」或订单详情中查看交付内容。'] },
      { heading: '平台角色', paragraphs: ['平台资源由本站整理或由资源提供方提供。我们要求资源提供方保证其拥有合法权利或授权，并对明显违法、侵权或高风险内容进行下架处理。', '平台不提供破解、私服搭建、外挂制作等技术支持，也不鼓励用户将资源用于违法或侵权用途。'] },
      { heading: '服务边界', paragraphs: ['我们提供资源整理、交付与售后支持，不承诺资源适用于所有环境。购买前请阅读资源详情中的技术规格、授权范围与兼容性说明。'] },
    ],
    contacts: [{ label: '联系邮箱', email: CONTACT_EMAIL }],
  },
  contact: {
    title: '联系我们',
    intro: '请优先使用站内工单，便于记录与跟进。',
    sections: [
      { heading: '售后与工单', paragraphs: ['登录后进入「个人中心 → 工单」，选择订单并描述问题。交付失败、链接失效、安装问题都可以提交。', '退款申请可在对应订单详情页提交，审核结果会通过站内消息通知。'] },
      { heading: '侵权投诉', paragraphs: ['如您认为站内资源侵犯您的著作权、商标权、专利权或其他合法权益，请通过侵权投诉邮箱提交权属证明、侵权链接和具体说明，我们会依法处理。'] },
      { heading: '其他事项', paragraphs: ['账号、订单、支付、发票或合作相关问题，可通过站内工单或联系邮箱与我们沟通。'] },
    ],
    contacts: [
      { label: '客服邮箱', email: CONTACT_EMAIL },
      { label: '侵权投诉邮箱', email: COPYRIGHT_EMAIL },
    ],
  },
  terms: {
    title: '用户协议',
    intro: '最后更新：2026-11-04。使用本站即表示你同意以下条款。',
    sections: [
      { heading: '账号', paragraphs: ['你应提供真实、可用的邮箱并妥善保管密码。账号仅限本人使用，不得转售、出租或用于违法用途。', '发现异常登录或账号被盗，请立即修改密码并通过工单联系。'] },
      { heading: '平台服务与资源说明', paragraphs: ['平台提供数字资源信息整理、展示、交付和售后协调服务。资源的具体名称、分类、功能、授权范围和交付方式以商品页展示及交付说明为准。', '平台不提供破解、私服搭建、外挂制作等技术支持。你应在购买前确认资源与自身需求、运行环境和授权范围相符。'] },
      { heading: '星币与订单', paragraphs: ['星币是站内服务余额，用于购买资源、组合包或会员，不可提现、不可转让，法律另有规定或双方另有约定的除外。人民币与星币的换算仅在充值页展示。', '签到币是每日签到获得的独立站内奖励，只能通过签到获得，不可充值、不可转让、不可提现。签到币与星币购买力相同，但属于不同币种；购买资源、组合包或会员时可以选择使用签到币抵扣，抵扣金额不得超过账户签到币余额和订单应付金额。', '订单创建后 30 分钟内有效。支付成功后开始交付；重复支付不会重复扣款。充值通道是否开放以页面展示为准。'] },
      { heading: '知识产权与使用授权', paragraphs: ['资源的知识产权归权利人所有。除商品页明确授权外，你仅可在授权范围内自行使用，不得复制、转售、传播、出租或用于侵犯他人权利的用途。', '平台尊重知识产权。发现侵权内容时，我们会根据权属证明和具体情况采取下架、断开链接、暂停相关服务等措施。'] },
      { heading: '退款规则', paragraphs: ['可在对应订单详情页对已支付订单提交退款申请，填写原因与说明。资源无法交付、交付链接失效且无法补发、资源与详情严重不符或重复购买同一资源，可申请退款。', '退款原则上按原支付路径退回：支付时使用的签到币退回签到币余额，使用的星币退回星币余额，外部支付按支付渠道规则退回。法律法规或支付平台规则另有要求的，从其规定。', '充值星币退款仅从星币余额中扣减，账户星币余额不足时无法退款；签到币不计入可退星币余额。', '资源已成功交付且可正常使用、因个人环境/技术能力/需求变化产生的不适用、已明确标注的折扣或清仓资源，原则上不支持退款；但法律规定或资源存在质量问题的除外。'] },
      { heading: '内容审核', paragraphs: ['用户上传的头像全部进入人工审核；评论会经过本地规则初审，疑似违规内容进入人工复核。', '人工复核判定违规的，平台会发送违规警告并记录违规次数。多次违规或严重违规的，平台可依法采取限制功能、暂停账号等措施。'] },
      { heading: '侵权投诉', paragraphs: ['如权利人认为站内资源或用户内容侵权，可通过侵权投诉邮箱提交身份/授权证明、权属证明、具体链接和说明。我们会进行核实并依法处理。', '对重复侵权或拒不整改的账号，平台可采取下架、限制发布或暂停服务等措施。'] },
      { heading: '账号封禁与解封', paragraphs: ['对严重违法、侵权、欺诈或其他严重违反本协议的行为，平台可依法暂停或终止相关服务，并保留相应记录。', '封禁账号可通过站内解封申请渠道提交材料。我们会在法律允许的范围内，根据违规情节、整改情况和相关证据进行审核，并提供申诉机会。'] },
      { heading: '隐私与数据', paragraphs: ['我们按照《隐私政策》处理账号、订单、交付、售后和安全相关信息。使用本站前请同时阅读《隐私政策》。'] },
      { heading: '未成年人', paragraphs: ['未成年人应在监护人指导下使用本站。不满 14 周岁的用户，应由监护人同意并协助完成相关操作。监护人如发现未成年人未经同意消费或提交信息，可通过工单联系我们处理。'] },
      { heading: '服务变更与终止', paragraphs: ['我们可能因业务调整、安全维护或法律要求变更、暂停部分服务，并尽量提前公告。服务终止时，未完成订单和未消费的星币将依法处理。'] },
      { heading: '责任限制', paragraphs: ['因用户环境、第三方平台或网络原因导致的问题，我们将提供合理协助，但不承担间接损失。法律规定不得限制或免除的责任，不受本条款影响。'] },
      { heading: '争议解决', paragraphs: ['本协议适用中华人民共和国法律。争议应先友好协商；协商不成的，可依法向有管辖权的人民法院提起诉讼。消费者依法享有的权利不因本条款而受到限制。', '如您在中华人民共和国境外使用本站，应同时遵守所在地法律；本协议不排除当地强制性消费者保护规定赋予您的权利。'] },
    ],
    contacts: [
      { label: '客服邮箱', email: CONTACT_EMAIL },
      { label: '侵权投诉邮箱', email: COPYRIGHT_EMAIL },
    ],
  },
  privacy: {
    title: '隐私政策',
    intro: '最后更新：2026-11-04。我们尽量少收集数据，并只用于账号、交易、售后和安全目的。',
    sections: [
      { heading: '运营者与联系方式', paragraphs: ['本站由个人经营者独立运营。你可以通过站内工单或客服邮箱联系我们。', '如涉及个人信息查阅、更正、删除、撤回同意或账号注销，请通过工单提交，我们会在法律要求的期限内处理。'] },
      { heading: '我们收集的信息', paragraphs: ['账号信息：昵称、邮箱、加密保存的密码、头像及审核状态。', '交易信息：订单、支付/退款流水、优惠券、交付记录、工单、退款与售后记录。', '设备与访问信息：登录时间、IP、浏览器基础信息、设备型号及用于安全风控的设备标识。', '分析与运营信息：匿名标识、访问路径、搜索词、资源/订单编号、广告展示与点击记录。', '位置信息：仅在您明确授权时收集，用于订单风控和售后排查；您可以拒绝授权，拒绝不影响正常下单。', '公开内容：昵称、头像、等级、头像框、排行榜名次以及您主动发表的评论。'] },
      { heading: '使用目的', paragraphs: ['提供登录、购买、交付、退款、客服、售后和安全风控；排查错误、改进搜索与商品体验；满足法律要求。', '我们不会出售你的个人信息，也不会将信息用于与上述目的无关的用途。'] },
      { heading: '保存期限', paragraphs: ['账号信息在账号存续期间保存；注销后，除法律要求保留的信息外，我们将删除或匿名化处理。', '订单、支付、退款和交付记录按照电子商务、财务和税务等法律要求保存。', '安全与访问日志按照网络安全相关要求保存；分析数据在实现目的后尽量匿名化或删除。'] },
      { heading: '第三方服务', paragraphs: ['我们会使用服务器托管、邮件发送、支付等基础设施服务商，仅在必要范围内向其提供完成服务所需的信息，并要求其采取相应的保密和安全措施。'] },
      { heading: '公开信息', paragraphs: ['你的昵称、头像、等级、头像框、排行榜名次和评论可能在站内公开展示。请勿在公开内容中提交身份证号、联系方式、住址等敏感信息。'] },
      { heading: 'Cookie 与本地存储', paragraphs: ['我们使用浏览器本地存储保存登录状态、最近搜索、主题设置、广告关闭状态、归因参数和设备标识等信息，用于保持登录、改善体验和安全风控。', '你可以通过浏览器设置清除本地数据；清除后可能需要重新登录或重新设置偏好。'] },
      { heading: '你的权利', paragraphs: ['你可以通过站内工单申请查阅、复制、更正、删除个人信息，撤回同意或注销账号。', '我们会在核验身份后依法处理；法律要求保留的信息除外。'] },
      { heading: '未成年人', paragraphs: ['未成年人应在监护人指导下使用本站。不满 14 周岁的用户，其个人信息处理应取得监护人同意。监护人可通过工单联系我们删除或更正相关信息。'] },
      { heading: '安全与泄露通知', paragraphs: ['我们采取访问控制、加密存储、审计日志等措施保护信息安全。如发生个人信息泄露、篡改或丢失，我们将依法采取补救措施并通知相关用户和主管部门。'] },
      { heading: '政策更新', paragraphs: ['我们可能根据业务或法律变化更新本政策，并在页面展示最新版本和更新时间。重大变更会以适当方式提示。'] },
    ],
    contacts: [{ label: '客服邮箱', email: CONTACT_EMAIL }],
  },
  copyright: {
    title: '侵权投诉',
    intro: '我们尊重知识产权。如认为站内资源或用户内容侵犯你的合法权益，请通过本页面提交投诉。',
    sections: [
      { heading: '受理范围', paragraphs: ['著作权、商标权、专利权、商业秘密、人格权或其他合法权益的侵权投诉。', '违法和不良信息举报也可通过同一邮箱提交，我们会根据内容性质转交处理。'] },
      { heading: '提交材料', paragraphs: ['权利人的姓名/名称、联系方式、身份证明或授权委托材料。', '权属证明，例如著作权登记、授权合同、商标注册证、专利证书、作品底稿或其他能够证明权利归属的材料。', '涉嫌侵权内容的具体链接、名称、位置和侵权说明。', '请在邮件中声明所提交材料真实、合法，并同意我们为处理投诉在必要范围内使用这些材料。'] },
      { heading: '处理流程', paragraphs: ['收到完整材料后，我们会进行初步核实，并根据情况采取下架、断开链接、限制展示或要求补充材料等措施。', '我们会将处理结果反馈至投诉邮箱，并保留处理记录。对复杂投诉，处理时间可能适当延长。'] },
      { heading: '反通知与申诉', paragraphs: ['被投诉方如认为内容不构成侵权，可提交权属或授权证明、反通知说明和联系方式。我们会将相关材料转交投诉方，并依法处理。'] },
      { heading: '重复侵权', paragraphs: ['对多次被认定侵权或拒不整改的账号，平台可采取限制发布、下架内容、暂停或终止服务等措施。'] },
      { heading: '注意事项', paragraphs: ['请勿提交虚假、恶意或明显缺乏依据的投诉。因虚假投诉造成他人损失的，投诉人应依法承担责任。'] },
    ],
    contacts: [{ label: '侵权投诉邮箱', email: COPYRIGHT_EMAIL }],
  },
};

export default function LegalPage() {
  const { page } = useParams<{ page: string }>();
  const content = PAGES[page ?? ''] ?? PAGES.about;
  const siteSettings = useSiteSettings();
  const contactEmail = siteSettings?.contactEmail?.trim() || CONTACT_EMAIL;
  const copyrightEmail = siteSettings?.copyrightEmail?.trim() || COPYRIGHT_EMAIL;
  const contacts = content.contacts?.map((contact) => ({
    ...contact,
    email: contact.email === COPYRIGHT_EMAIL ? copyrightEmail : contactEmail,
  })) ?? [];
  useSeo({
    title: content.title,
    description: content.intro,
    canonicalPath: `/legal/${page ?? 'about'}`,
  });

  return (
    <main className="legal-page">
      <Link to="/" className="legal-page__back">← 返回首页</Link>
      <header className="legal-page__head">
        <p className="legal-page__eyebrow">拾源 SRC.BEST</p>
        <h1>{content.title}</h1>
        <p className="legal-page__intro">{content.intro}</p>
      </header>
      <div className="legal-page__body">
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
        {contacts.length ? (
          <section>
            <h2>联系方式</h2>
            {contacts.map((contact) => (
              <p key={contact.email}>
                {contact.label}：
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
            ))}
          </section>
        ) : null}
      </div>
      <p className="legal-page__note">如对以上条款有疑问，请通过站内工单或页面所列邮箱联系我们。</p>
    </main>
  );
}
