import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import NewsDetailClientWrapper from '@/components/news/NewsDetailClientWrapper';
import RelatedNewsGrid from '@/components/news/RelatedNewsGrid';
import WordPressLinkPreview from '@/components/news/WordPressLinkPreview';
import AdSlot from '@/components/ads/AdSlot';
import { notFound } from 'next/navigation';
import dynamic from 'next/dynamic';
import WordPressService from '@/lib/wordpressService';
import { WordPressPost } from '@/types/wordpress';
import { generatePageMetadata, generateNewsSchema } from '@/lib/seo';
import JsonLd from '@/components/SEO/JsonLd';

const NewsSectionsSidebar = dynamic(() => import('@/components/news/NewsSectionsSidebar'), { ssr: false });

// Revalidar cada 60 segundos (ISR)
export const revalidate = 60;

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const post = await getPostBySlug(params.slug);
  
  if (!post) {
    return generatePageMetadata({
      title: 'Noticia no encontrada',
      description: 'La noticia que buscas no existe o ha sido eliminada.',
      image: null,
      path: `/${params.slug}`,
      type: 'website',
      publishedTime: null,
      author: null,
      section: null,
      keywords: 'radio columbia, noticias costa rica, noticia no encontrada'
    });
  }

  const cleanTitle = WordPressService.cleanHtml(post.title.rendered);
  const cleanDescription = WordPressService.cleanHtml(post.excerpt.rendered);
  const featuredImage = WordPressService.getFeaturedImage(post);
  const author = WordPressService.getAuthor(post);
  const category = post._embedded?.['wp:term']?.[0]?.[0]?.name;

  return generatePageMetadata({
    title: cleanTitle,
    description: cleanDescription || `Lee la última noticia de ${category || 'Radio Columbia'}: ${cleanTitle}`,
    image: featuredImage,
    path: `/${post.slug}`,
    type: 'article',
    publishedTime: post.date,
    author,
    section: category,
    keywords: `${cleanTitle}, ${category}, radio columbia, noticias costa rica, ${author}`
  });
}

function addHeadingIds(html: string) {
    let count = 0;
    return html.replace(/<(h[23])([^>]*)>/gi, (match, tag, attrs) => {
        if (/id=/.test(attrs)) return match;
        return `<${tag}${attrs} id="section-${count++}">`;
    });
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// Corta el contenido después del párrafo número `n` de primer nivel, para
// intercalar el anuncio. Solo cuenta <p> que no estén dentro de otro elemento
// (blockquote, listas, figure, embeds…), así el corte nunca deja HTML a medias.
// Si la nota tiene `n` párrafos o menos, devuelve todo en la primera parte y
// el anuncio queda al final.
function splitAfterTopLevelParagraph(html: string, n: number): [string, string] {
    const tagRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g;
    let depth = 0;
    let count = 0;
    let cut = -1;
    let match: RegExpExecArray | null;
    while ((match = tagRe.exec(html))) {
        const [, closing, rawName, selfClosing] = match;
        if (!rawName) continue; // comentario
        const name = rawName.toLowerCase();
        if (closing) {
            depth = Math.max(0, depth - 1);
            if (depth === 0 && name === 'p' && ++count === n) cut = tagRe.lastIndex;
        } else if (!VOID_TAGS.has(name) && !selfClosing) {
            depth++;
        }
    }
    if (cut === -1 || count <= n) return [html, ''];
    return [html.slice(0, cut), html.slice(cut)];
}

const ARTICLE_PROSE_CLASSES = "prose prose-invert text-[#2F3037]/80 prose-a:text-[#2F3037]/70 prose-strong:text-[#2F3037] text-sm md:text-base [&_ul]:list-none [&_ul]:pl-0 [&_li]:before:content-['•'] [&_li]:before:text-[#01A299] [&_li]:before:mr-2 [&_li]:before:text-lg [&_li]:before:font-bold";

function removeFeaturedImageFromContent(html: string, featuredImageUrl: string): string {
    if (!featuredImageUrl || featuredImageUrl === '/placeholder-news.jpg') {
        return html;
    }

    const escapedUrl = featuredImageUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const imgRegex = new RegExp(`<img[^>]*src="${escapedUrl}"[^>]*>`, 'i');
    return html.replace(imgRegex, '');
}

// Evita golpear WordPress con rutas de assets estáticos (íconos, feeds, etc.)
// que un crawler o navegador pide pero que no calzan con el archivo estático
// generado (p. ej. apple-touch-icon.png, ads.txt, feed).
const NON_POST_SLUG_RE = /\.(png|jpg|jpeg|ico|xml|txt|webmanifest|json)$/i;

// Devuelve null SOLO si WordPress confirma que el post no existe.
//
// Si WordPress no responde, getPostBySlug lanza WordPressUnavailableError y
// dejamos que propague a propósito: no debe convertirse en notFound(). Antes
// cualquier fallo de red acababa en un 404 cacheado, así que durante la caída
// todos los artículos reales devolvían 404 —justo mientras Google rastreaba—.
// Al propagar, el ISR de Next.js sigue sirviendo la última versión buena de
// las páginas ya generadas y nunca cachea un 404 falso.
async function getPostBySlug(slug: string): Promise<WordPressPost | null> {
    if (NON_POST_SLUG_RE.test(slug)) return null;
    return await WordPressService.getPostBySlug(slug);
}

async function getRelatedPosts(categoryId: number, excludeId: number): Promise<WordPressPost[]> {
    return await WordPressService.getRelatedPosts(categoryId, excludeId, 3);
}

export default async function NewsDetailPage({ params }: { params: { slug: string } }) {
    const post = await getPostBySlug(params.slug);
    if (!post) return notFound();

    const featuredImage = WordPressService.getFeaturedImage(post) || '/placeholder-news.jpg';

    const contentWithoutFeaturedImage = removeFeaturedImageFromContent(post.content.rendered, featuredImage);
    const htmlWithIds = addHeadingIds(contentWithoutFeaturedImage);
    const [contentBeforeAd, contentAfterAd] = splitAfterTopLevelParagraph(htmlWithIds, 2);

    const mainCategory = post._embedded?.['wp:term']?.[0]?.[0];
    const categoryId = mainCategory?.id;

    let relatedPosts: WordPressPost[] = [];
    if (categoryId) {
        relatedPosts = await getRelatedPosts(categoryId, post.id);
    }

    const author = WordPressService.getAuthor(post);
    const formatDate = WordPressService.formatDate;
    const cleanTitle = WordPressService.cleanHtml(post.title.rendered);

    const newsSchema = generateNewsSchema(post);

    return (
        <>
            <JsonLd data={newsSchema} />
            <WordPressLinkPreview />
            <Navbar />
            <AdSlot placement="header" className="mx-2 mb-4" />
            <NewsDetailClientWrapper>
                <div className="mx-auto relative">
                    <div className="flex flex-col lg:flex-row gap-4 lg:gap-16 font-outfit">
                        <div className="flex-1 order-2 lg:order-1 items-center justify-center text-center">
                            <div className='px-4 sm:px-6 lg:px-10 py-8 sm:py-12 bg-[#F8FBFF] mx-2 my-4 rounded-2xl'>
                                <div className='flex flex-col gap-4 text-center justify-center items-center max-w-xl mx-auto'>
                                    {mainCategory && (
                                        <span className="inline-block px-4 py-2 rounded-full bg-[#01A299] text-white text-xs font-normal">
                                            {mainCategory.name}
                                        </span>
                                    )}
                                    <h1 className="text-lg md:text-xl lg:text-2xl font-semibold text-[#2F3037]">
                                        {cleanTitle}
                                    </h1>
                                    <div className="mb-6 text-[#2F3037]/80 text-sm font-semibold">
                                        {author} <span className="text-[#2F3037]/60">- {formatDate(post.date)}</span>
                                    </div>
                                </div>
                                <div className="mb-8">
                                    <img
                                        src={featuredImage}
                                        alt={cleanTitle}
                                        className="w-full max-h-[440px] object-cover object-[60%_40%] rounded-2xl mx-auto"
                                    />
                                </div>
                                <div className="flex flex-row gap-8">
                                    <div className="hidden lg:block text-left w-full lg:w-[20%]">
                                        <NewsSectionsSidebar html={htmlWithIds} />
                                    </div>
                                    {/* El anuncio va entre dos bloques de contenido y fuera
                                        de .prose, cuyo estilo de img lo estiraría. */}
                                    <article className="w-full lg:w-[80%] mx-auto text-left">
                                        <div className={ARTICLE_PROSE_CLASSES} dangerouslySetInnerHTML={{ __html: contentBeforeAd }} />
                                        <AdSlot placement="article-inline" className="my-6" />
                                        {contentAfterAd && (
                                            <div className={ARTICLE_PROSE_CLASSES} dangerouslySetInnerHTML={{ __html: contentAfterAd }} />
                                        )}
                                    </article>
                                </div>
                            </div>

                            <div className="px-4 sm:px-6 py-8 sm:py-12 bg-[#F8FBFF] mx-2 mt-4 rounded-2xl text-left">
                                {relatedPosts.length > 0 && <RelatedNewsGrid posts={relatedPosts} />}
                            </div>
                        </div>
                    </div>
                </div>
            </NewsDetailClientWrapper>
            <Footer />
        </>
    );
} 