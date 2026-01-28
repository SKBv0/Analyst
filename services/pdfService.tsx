import React from 'react';
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Image,
  pdf,
} from '@react-pdf/renderer';
import { YFinanceData, AIReport } from '../types';
import html2canvas from 'html2canvas';
import logger from './logger';

const styles = StyleSheet.create({
  page: {
    padding: 30,
    backgroundColor: '#ffffff',
    fontFamily: 'Helvetica',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  tickerContainer: {
    flex: 1,
  },
  ticker: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#111827',
    letterSpacing: -0.5,
  },
  companyName: {
    fontSize: 11,
    color: '#6b7280',
    marginTop: 4,
  },
  priceContainer: {
    alignItems: 'flex-end',
  },
  price: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#111827',
  },
  changePositive: {
    fontSize: 11,
    color: '#059669',
    marginTop: 2,
  },
  changeNegative: {
    fontSize: 11,
    color: '#dc2626',
    marginTop: 2,
  },
  verdictBox: {
    backgroundColor: '#f3f4f6',
    padding: 10,
    borderRadius: 4,
    marginBottom: 12,
    alignItems: 'center',
  },
  verdictLabel: {
    fontSize: 9,
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  verdict: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#111827',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
  },
  metricBox: {
    width: '25%',
    padding: 8,
    borderRightWidth: 1,
    borderRightColor: '#e5e7eb',
  },
  metricBoxLast: {
    width: '25%',
    padding: 8,
    borderRightWidth: 0,
  },
  metricLabel: {
    fontSize: 8,
    color: '#9ca3af',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metricValue: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#111827',
    marginTop: 2,
  },
  section: {
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#374151',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    paddingBottom: 3,
  },
  sectionContent: {
    fontSize: 10,
    color: '#4b5563',
    lineHeight: 1.4,
  },
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 30,
    right: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#9ca3af',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    paddingTop: 6,
  },
  pageNumber: {
    fontSize: 8,
    color: '#9ca3af',
  },
  chartImage: {
    width: '100%',
    marginBottom: 8,
    maxHeight: 150,
    objectFit: 'contain',
  },
  table: {
    width: '100%',
    marginBottom: 8,
    borderCollapse: 'collapse',
  },
  tableRow: {
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  tableCell: {
    fontSize: 9,
    padding: 6,
    color: '#4b5563',
  },
  tableCellLabel: {
    fontWeight: 'bold',
    color: '#374151',
  },
  twoColumnGrid: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  column: {
    flex: 1,
    marginRight: 12,
  },
  columnLast: {
    flex: 1,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
    borderBottomWidth: 0.5,
    borderBottomColor: '#f3f4f6',
  },
  metricRowLabel: {
    fontSize: 9,
    color: '#6b7280',
  },
  metricRowValue: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#111827',
  },
});

interface ReportPDFProps {
  ticker: string;
  data: YFinanceData;
  report: AIReport;
  chartImages?: string[];
}

const formatNumber = (value: string | number | null | undefined, fallback = 'N/A'): string => {
  if (value === null || value === undefined || value === 'N/A' || value === '') return fallback;
  if (typeof value === 'number') {
    if (value > 1000000000) return `$${(value / 1000000000).toFixed(2)}B`;
    if (value > 1000000) return `$${(value / 1000000).toFixed(2)}M`;
    if (value > 1000) return `$${(value / 1000).toFixed(2)}K`;
    return value.toFixed(2);
  }
  return String(value);
};

const hasArray = (arr?: any[]) => Array.isArray(arr) && arr.length > 0;
const assetType = (data: YFinanceData) => (data.assetType || 'EQUITY').toUpperCase();
const isCrypto = (data: YFinanceData) => assetType(data) === 'CRYPTOCURRENCY';
const isIndex = (data: YFinanceData) => assetType(data) === 'INDEX';
const supportsFundamentals = (data: YFinanceData) => !(isCrypto(data) || isIndex(data));
const supportsAnalyst = (data: YFinanceData) => supportsFundamentals(data);

export const ReportPDF: React.FC<ReportPDFProps> = ({ ticker, data, report, chartImages = [] }) => {
  const isPositive = data.price.changePercent >= 0;
  const showConsensusTargets = supportsAnalyst(data) && Number.isFinite(data.analysts?.targetMean) && data.analysts.targetMean > 0;
  const showKeyFinancials = supportsFundamentals(data) && Object.values(data.financials || {}).some((value) => value && value !== 'N/A');
  const showCalendarEvents = supportsFundamentals(data) && Boolean(
    data.calendarEvents?.earningsDate ||
    data.calendarEvents?.exDividendDate ||
    (data.calendarEvents?.dividend || 0) > 0
  );
  const showESG = supportsFundamentals(data) && !!data.esg && data.esg.totalScore > 0;
  const showInsiderActivity = supportsFundamentals(data) && hasArray(data.insiderTransactions);
  const showAnalystActions = supportsAnalyst(data) && hasArray(data.upgradeDowngradeHistory);
  const showOwnershipSection = supportsFundamentals(data) && data.majorHolders && hasArray(data.holders?.institutional);
  const showNews = hasArray(data.news);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.tickerContainer}>
            <Text style={styles.ticker}>{ticker || 'N/A'}</Text>
            <Text style={styles.companyName}>
              {data.profile?.name || 'Unknown'} | {data.profile?.sector && data.profile.sector !== 'N/A' ? data.profile.sector : (data.assetType || 'Asset')}
            </Text>
          </View>
          <View style={styles.priceContainer}>
            <Text style={styles.price}>${data.price?.current != null ? data.price.current.toFixed(2) : '0.00'}</Text>
            <Text style={isPositive ? styles.changePositive : styles.changeNegative}>
              {isPositive ? '+' : ''}{data.price?.change != null ? data.price.change.toFixed(2) : '0.00'} ({data.price?.changePercent != null ? data.price.changePercent.toFixed(2) : '0.00'}%)
            </Text>
          </View>
        </View>

        <View style={styles.verdictBox}>
          <Text style={styles.verdictLabel}>AI Analysis Verdict</Text>
          <Text style={styles.verdict}>{report.verdict}</Text>
        </View>

        <View style={styles.metricsGrid}>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>P/E Ratio</Text>
            <Text style={styles.metricValue}>{data.financials?.peRatio != null ? String(data.financials.peRatio) : 'N/A'}</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>EPS</Text>
            <Text style={styles.metricValue}>{data.financials?.eps != null ? String(data.financials.eps) : 'N/A'}</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>52W High</Text>
            <Text style={styles.metricValue}>${data.price?.high52 != null ? data.price.high52.toFixed(2) : '0.00'}</Text>
          </View>
          <View style={styles.metricBoxLast}>
            <Text style={styles.metricLabel}>52W Low</Text>
            <Text style={styles.metricValue}>${data.price?.low52 != null ? data.price.low52.toFixed(2) : '0.00'}</Text>
          </View>
        </View>

        {Boolean(showConsensusTargets) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Consensus Targets</Text>
            <View style={styles.twoColumnGrid}>
              <View style={styles.column}>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Target Low</Text>
                  <Text style={styles.metricRowValue}>${data.analysts?.targetLow != null ? data.analysts.targetLow.toFixed(2) : 'N/A'}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Target Mean</Text>
                  <Text style={styles.metricRowValue}>${data.analysts?.targetMean != null ? data.analysts.targetMean.toFixed(2) : 'N/A'}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Target High</Text>
                  <Text style={styles.metricRowValue}>${data.analysts?.targetHigh != null ? data.analysts.targetHigh.toFixed(2) : 'N/A'}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Consensus</Text>
                  <Text style={styles.metricRowValue}>{data.analysts.consensus}</Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {Boolean(chartImages[0]) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Price Chart</Text>
            <Image src={chartImages[0]} style={styles.chartImage} />
          </View>
        )}

        {Boolean(report.summary && report.summary.trim().length > 0) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Executive Summary</Text>
            <Text style={styles.sectionContent}>{report.summary}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text>Analyst Report</Text>
          <Text>Generated: {new Date(report.generatedAt).toLocaleDateString()}</Text>
        </View>
      </Page>

      <Page size="A4" style={styles.page}>
        {Boolean(chartImages[1]) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Annual Performance</Text>
            <Image src={chartImages[1]} style={styles.chartImage} />
          </View>
        )}
        {Boolean(chartImages[2]) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Analyst Recommendations</Text>
            <Image src={chartImages[2]} style={styles.chartImage} />
          </View>
        )}

        {Boolean(report.technicalAnalysis && report.technicalAnalysis.trim().length > 10) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Technical Analysis</Text>
            <Text style={styles.sectionContent}>{report.technicalAnalysis}</Text>
          </View>
        )}

        {Boolean(report.fundamentalAnalysis && report.fundamentalAnalysis.trim().length > 10) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Fundamental Analysis</Text>
            <Text style={styles.sectionContent}>{report.fundamentalAnalysis}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text>Analyst Report</Text>
          <Text style={styles.pageNumber}>Page 2</Text>
        </View>
      </Page>

      <Page size="A4" style={styles.page}>
        {Boolean(report.riskAssessment && report.riskAssessment.trim().length > 10) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Risk Assessment</Text>
            <Text style={styles.sectionContent}>{report.riskAssessment}</Text>
          </View>
        )}

        {Boolean(report.operationalRoadmap && report.operationalRoadmap.trim().length > 10) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Operational Roadmap</Text>
            <Text style={styles.sectionContent}>{report.operationalRoadmap}</Text>
          </View>
        )}

        {Boolean(report.marketTrends && report.marketTrends.trim().length > 10) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Market Trends</Text>
            <Text style={styles.sectionContent}>{report.marketTrends}</Text>
          </View>
        )}

        {Boolean(showKeyFinancials) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Key Financials (TTM)</Text>
            <View style={styles.twoColumnGrid}>
              <View style={styles.column}>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Revenue</Text>
                  <Text style={styles.metricRowValue}>{formatNumber(data.financials.revenue)}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Gross Margin</Text>
                  <Text style={styles.metricRowValue}>{data.financials.grossMargin}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>EBITDA</Text>
                  <Text style={styles.metricRowValue}>{formatNumber(data.financials.ebitda)}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Net Income</Text>
                  <Text style={styles.metricRowValue}>{formatNumber(data.financials.netIncome)}</Text>
                </View>
              </View>
              <View style={styles.columnLast}>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>PEG Ratio</Text>
                  <Text style={styles.metricRowValue}>{data.financials.pegRatio}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Debt/Equity</Text>
                  <Text style={styles.metricRowValue}>{data.financials.debtToEquity}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Free Cash Flow</Text>
                  <Text style={styles.metricRowValue}>{formatNumber(data.financials.freeCashFlow)}</Text>
                </View>
                <View style={styles.metricRow}>
                  <Text style={styles.metricRowLabel}>Beta</Text>
                  <Text style={styles.metricRowValue}>{data.financials.beta}</Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {Boolean(showCalendarEvents) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Upcoming Events</Text>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Earnings Date</Text>
              <Text style={styles.metricRowValue}>{data.calendarEvents?.earningsDate || 'N/A'}</Text>
            </View>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Ex-Dividend Date</Text>
              <Text style={styles.metricRowValue}>{data.calendarEvents?.exDividendDate || 'N/A'}</Text>
            </View>
            {Boolean(data.calendarEvents?.dividend && data.calendarEvents.dividend > 0) && (
              <View style={styles.metricRow}>
                <Text style={styles.metricRowLabel}>Dividend Rate</Text>
                <Text style={styles.metricRowValue}>${data.calendarEvents?.dividend != null ? data.calendarEvents.dividend.toFixed(2) : '0.00'}</Text>
              </View>
            )}
          </View>
        )}

        {Boolean(showESG) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>ESG Risk Rating</Text>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Total Score</Text>
              <Text style={styles.metricRowValue}>{data.esg?.totalScore ?? 'N/A'}</Text>
            </View>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Environment</Text>
              <Text style={styles.metricRowValue}>{data.esg?.environmentScore ?? 'N/A'}</Text>
            </View>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Social</Text>
              <Text style={styles.metricRowValue}>{data.esg?.socialScore ?? 'N/A'}</Text>
            </View>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Governance</Text>
              <Text style={styles.metricRowValue}>{data.esg?.governanceScore ?? 'N/A'}</Text>
            </View>
            <View style={styles.metricRow}>
              <Text style={styles.metricRowLabel}>Risk Level</Text>
              <Text style={styles.metricRowValue}>{data.esg?.riskLevel || 'N/A'}</Text>
            </View>
          </View>
        )}

        <View style={styles.footer}>
          <Text>Analyst Report</Text>
          <Text style={styles.pageNumber}>Page 3</Text>
        </View>
      </Page>

      {Boolean(showInsiderActivity) && (
        <Page size="A4" style={styles.page}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Insider Activity</Text>
            {data.insiderTransactions.slice(0, 10).map((t, i) => (
              <View key={i} style={styles.metricRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.metricRowValue}>{t.name || 'N/A'}</Text>
                  <Text style={[styles.metricRowLabel, { fontSize: 8 }]}>{t.relation || 'N/A'} • {t.date || 'N/A'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.metricRowValue, { color: t.transaction.includes('Buy') ? '#059669' : '#dc2626' }]}>
                    {t.transaction.includes('Buy') ? '+' : '-'}{t.shares != null ? t.shares.toLocaleString() : '0'} shares
                  </Text>
                  <Text style={styles.metricRowLabel}>${t.value != null ? t.value.toLocaleString() : '0'}</Text>
                </View>
              </View>
            ))}
          </View>

          {Boolean(showAnalystActions) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Recent Analyst Actions</Text>
              {data.upgradeDowngradeHistory.slice(0, 10).map((action, i) => (
                <View key={i} style={styles.metricRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metricRowValue}>{action.firm || 'N/A'}</Text>
                    <Text style={[styles.metricRowLabel, { fontSize: 8 }]}>{action.date || 'N/A'}</Text>
                  </View>
                  <Text style={styles.metricRowValue}>{action.toGrade || action.action || 'N/A'}</Text>
                </View>
              ))}
            </View>
          )}

          {Boolean(showOwnershipSection) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Ownership & Dominance</Text>
              <View style={styles.metricRow}>
                <Text style={styles.metricRowLabel}>Insiders</Text>
                <Text style={styles.metricRowValue}>
                  {data.majorHolders?.insidersPercent != null ? `${(data.majorHolders.insidersPercent * 100).toFixed(2)}%` : 'N/A'}
                </Text>
              </View>
              <View style={styles.metricRow}>
                <Text style={styles.metricRowLabel}>Institutions</Text>
                <Text style={styles.metricRowValue}>
                  {data.majorHolders?.institutionsPercent != null ? `${(data.majorHolders.institutionsPercent * 100).toFixed(2)}%` : 'N/A'}
                </Text>
              </View>
              <Text style={[styles.sectionTitle, { marginTop: 12, marginBottom: 8 }]}>Top Institutions</Text>
              {data.holders.institutional.slice(0, 5).map((h, i) => (
                <View key={i} style={styles.metricRow}>
                  <Text style={styles.metricRowValue}>{h.name || 'N/A'}</Text>
                  <Text style={styles.metricRowLabel}>{h.share != null ? String(h.share) : 'N/A'}</Text>
                </View>
              ))}
            </View>
          )}

          <View style={styles.footer}>
            <Text>Analyst Report</Text>
            <Text style={styles.pageNumber}>Page 4</Text>
          </View>
        </Page>
      )}

      {Boolean(showNews) && (
        <Page size="A4" style={styles.page}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Market Intelligence</Text>
            {data.news.slice(0, 15).map((n, i) => (
              <View key={i} style={{ marginBottom: 12 }}>
                <Text style={[styles.metricLabel, { fontSize: 8, marginBottom: 2 }]}>
                  {n.publisher || 'Unknown'} • {n.providerPublishTime ? new Date(n.providerPublishTime * 1000).toLocaleDateString() : 'N/A'}
                </Text>
                <Text style={[styles.sectionContent, { fontSize: 9 }]}>{n.title || 'No title'}</Text>
              </View>
            ))}
          </View>

          {Boolean(report.sources && report.sources.length > 0) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Citations</Text>
              {report.sources.map((s, i) => (
                <Text key={i} style={[styles.sectionContent, { fontSize: 8, marginBottom: 4 }]}>
                  [{i + 1}] {s.title || 'No title'}
                </Text>
              ))}
            </View>
          )}

          <View style={styles.footer}>
            <Text>Analyst Report</Text>
            <Text style={styles.pageNumber}>Page {showInsiderActivity ? 5 : 4}</Text>
          </View>
        </Page>
      )}
    </Document>
  );
};

const captureChart = async (selector: string): Promise<string | null> => {
  try {
    const element = document.querySelector(selector);
    if (!element) return null;
    
    await new Promise(resolve => setTimeout(resolve, 300));
    
    const clonedElement = element.cloneNode(true) as HTMLElement;
    const rect = element.getBoundingClientRect();
    const computedStyle = window.getComputedStyle(element);
    const scrollWidth = element.scrollWidth || rect.width;
    const scrollHeight = element.scrollHeight || rect.height;
    
    clonedElement.style.position = 'absolute';
    clonedElement.style.left = '-9999px';
    clonedElement.style.top = '0';
    clonedElement.style.width = `${Math.max(scrollWidth, rect.width, 1200)}px`;
    clonedElement.style.height = `${scrollHeight}px`;
    clonedElement.style.maxWidth = 'none';
    clonedElement.style.maxHeight = 'none';
    clonedElement.style.overflow = 'visible';
    clonedElement.style.zIndex = '-1000';
    
    const svgElements = clonedElement.querySelectorAll('svg');
    svgElements.forEach((svg) => {
      const svgRect = svg.getBoundingClientRect();
      if (svgRect.width > 0 && svgRect.height > 0) {
        svg.setAttribute('width', `${Math.max(svgRect.width, 1200)}`);
        svg.setAttribute('height', `${svgRect.height}`);
        svg.setAttribute('style', `width: ${Math.max(svgRect.width, 1200)}px; height: ${svgRect.height}px;`);
      }
    });
    
    document.body.appendChild(clonedElement);
    
    await new Promise(resolve => setTimeout(resolve, 200));
    
    const convertOklabToRgb = (colorValue: string): string | null => {
      if (!colorValue || (!colorValue.includes('oklch') && !colorValue.includes('oklab'))) {
        return null;
      }
      
      const tempEl = document.createElement('div');
      tempEl.style.color = colorValue;
      document.body.appendChild(tempEl);
      const rgbValue = window.getComputedStyle(tempEl).color;
      document.body.removeChild(tempEl);
      
      if (rgbValue && !rgbValue.includes('oklch') && !rgbValue.includes('oklab')) {
        return rgbValue;
      }
      return null;
    };

    const allElements = clonedElement.querySelectorAll('*');
    allElements.forEach((el) => {
      const htmlEl = el as HTMLElement;
      const computed = window.getComputedStyle(el);
      const style = htmlEl.style;
      
      const propertiesToConvert = [
        'color', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderRightColor', 
        'borderBottomColor', 'borderLeftColor', 'fill', 'stroke'
      ];

      propertiesToConvert.forEach(prop => {
        const value = computed.getPropertyValue(prop);
        if (value) {
          const rgbValue = convertOklabToRgb(value);
          if (rgbValue) {
            style.setProperty(prop, rgbValue, 'important');
          }
        }
      });

      if (el instanceof SVGElement) {
        const svgEl = el as SVGElement;
        const fill = svgEl.getAttribute('fill');
        const stroke = svgEl.getAttribute('stroke');
        
        if (fill) {
          const rgbFill = convertOklabToRgb(fill);
          if (rgbFill) {
            svgEl.setAttribute('fill', rgbFill);
          }
        }
        
        if (stroke) {
          const rgbStroke = convertOklabToRgb(stroke);
          if (rgbStroke) {
            svgEl.setAttribute('stroke', rgbStroke);
          }
        }
      }
    });
    
    const targetWidth = Math.max(scrollWidth, rect.width, 1200);
    const canvas = await html2canvas(clonedElement, {
      backgroundColor: '#121214',
      scale: 2,
      logging: false,
      useCORS: true,
      allowTaint: false,
      proxy: undefined,
      width: targetWidth,
      height: scrollHeight,
      windowWidth: targetWidth,
      windowHeight: scrollHeight,
      ignoreElements: (element) => {
        return element.classList.contains('no-capture');
      },
      onclone: (clonedDoc) => {
        const clonedBody = clonedDoc.body;
        const images = clonedBody.querySelectorAll('img');
        images.forEach((img) => {
          if (img.src && img.src.startsWith('http') && !img.crossOrigin) {
            img.crossOrigin = 'anonymous';
          }
        });

        const clonedSvgElements = clonedBody.querySelectorAll('svg');
        clonedSvgElements.forEach((svg) => {
          const svgRect = svg.getBoundingClientRect();
          const svgWidth = svgRect.width || parseInt(svg.getAttribute('width') || '0') || targetWidth;
          const svgHeight = svgRect.height || parseInt(svg.getAttribute('height') || '0') || scrollHeight;
          const finalWidth = Math.max(svgWidth, targetWidth);
          
          svg.setAttribute('width', `${finalWidth}`);
          svg.setAttribute('height', `${svgHeight}`);
          const currentViewBox = svg.getAttribute('viewBox');
          if (!currentViewBox) {
            svg.setAttribute('viewBox', `0 0 ${finalWidth} ${svgHeight}`);
          }
          svg.style.width = `${finalWidth}px`;
          svg.style.height = `${svgHeight}px`;
          svg.style.maxWidth = 'none';
          svg.style.overflow = 'visible';
        });

        const allContainers = clonedBody.querySelectorAll('*');
        allContainers.forEach((container) => {
          const htmlContainer = container as HTMLElement;
          if (htmlContainer.style) {
            htmlContainer.style.overflow = 'visible';
            htmlContainer.style.maxWidth = 'none';
            htmlContainer.style.width = htmlContainer.style.width || 'auto';
          }
        });

        const convertOklabToRgbInClone = (colorValue: string): string | null => {
          if (!colorValue || (!colorValue.includes('oklch') && !colorValue.includes('oklab'))) {
            return null;
          }
          
          try {
            const tempEl = clonedDoc.createElement('div');
            tempEl.style.color = colorValue;
            clonedBody.appendChild(tempEl);
            const rgbValue = window.getComputedStyle(tempEl).color;
            clonedBody.removeChild(tempEl);
            
            if (rgbValue && !rgbValue.includes('oklch') && !rgbValue.includes('oklab') && rgbValue !== 'rgba(0, 0, 0, 0)') {
              return rgbValue;
            }
          } catch (e) {
            // Fallback: ignore if conversion fails
          }
          return null;
        };

        const convertColorInString = (str: string): string => {
          const oklabRegex = /oklab\([^)]+\)|oklch\([^)]+\)/gi;
          return str.replace(oklabRegex, (match) => {
            const rgbValue = convertOklabToRgbInClone(match);
            return rgbValue || 'transparent';
          });
        };

        const allClonedElements = clonedBody.querySelectorAll('*');
        allClonedElements.forEach((el) => {
          try {
            const htmlEl = el as HTMLElement;
            const computed = window.getComputedStyle(el);
            const style = htmlEl.style;
            
            const allProperties = Array.from(computed);
            allProperties.forEach(prop => {
              try {
                const value = computed.getPropertyValue(prop);
                if (value && (value.includes('oklch') || value.includes('oklab'))) {
                  const rgbValue = convertOklabToRgbInClone(value);
                  if (rgbValue) {
                    style.setProperty(prop, rgbValue, 'important');
                  } else {
                    const converted = convertColorInString(value);
                    if (converted !== value) {
                      style.setProperty(prop, converted, 'important');
                    } else {
                      style.setProperty(prop, 'transparent', 'important');
                    }
                  }
                }
              } catch (e) {
                // Skip if property access fails
              }
            });

            if (el instanceof SVGElement) {
              const svgEl = el as SVGElement;
              const fill = svgEl.getAttribute('fill');
              const stroke = svgEl.getAttribute('stroke');
              
              if (fill && (fill.includes('oklch') || fill.includes('oklab'))) {
                const rgbFill = convertOklabToRgbInClone(fill);
                if (rgbFill) {
                  svgEl.setAttribute('fill', rgbFill);
                } else {
                  svgEl.setAttribute('fill', 'transparent');
                }
              }
              
              if (stroke && (stroke.includes('oklch') || stroke.includes('oklab'))) {
                const rgbStroke = convertOklabToRgbInClone(stroke);
                if (rgbStroke) {
                  svgEl.setAttribute('stroke', rgbStroke);
                } else {
                  svgEl.setAttribute('stroke', 'transparent');
                }
              }
            }

            const styleAttr = el.getAttribute('style');
            if (styleAttr && (styleAttr.includes('oklch') || styleAttr.includes('oklab'))) {
              const converted = convertColorInString(styleAttr);
              if (converted !== styleAttr) {
                el.setAttribute('style', converted);
              }
            }
          } catch (e) {
            // Skip element if processing fails
          }
        });

        const styleSheets = Array.from(clonedDoc.styleSheets);
        styleSheets.forEach((sheet) => {
          try {
            const rules = Array.from(sheet.cssRules || []);
            rules.forEach((rule) => {
              if (rule instanceof CSSStyleRule) {
                const style = rule.style;
                const allProps = Array.from(style);
                allProps.forEach(prop => {
                  const value = style.getPropertyValue(prop);
                  if (value && (value.includes('oklch') || value.includes('oklab'))) {
                    const rgbValue = convertOklabToRgbInClone(value);
                    if (rgbValue) {
                      style.setProperty(prop, rgbValue, 'important');
                    } else {
                      const converted = convertColorInString(value);
                      if (converted !== value) {
                        style.setProperty(prop, converted, 'important');
                      }
                    }
                  }
                });
              }
            });
          } catch (e) {
            // Skip stylesheet if access fails (CORS, etc.)
          }
        });
      },
    });
    
    document.body.removeChild(clonedElement);
    
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl;
  } catch (error) {
    logger.error('Failed to capture chart for PDF', error, { context: 'pdfService' });
    return null;
  }
};

export const generatePDF = async (
  ticker: string,
  data: YFinanceData,
  report: AIReport,
  chartImages: string[] = []
): Promise<Blob> => {
  const blob = await pdf(
    <ReportPDF ticker={ticker} data={data} report={report} chartImages={chartImages} />
  ).toBlob();
  return blob;
};

export const downloadPDF = async (
  ticker: string,
  data: YFinanceData,
  report: AIReport
): Promise<void> => {
  const chartImages: string[] = [];
  
  await new Promise(resolve => setTimeout(resolve, 1000));
  
  const waitForElement = (selector: string, timeout = 3000): Promise<Element | null> => {
    return new Promise((resolve) => {
      const element = document.querySelector(selector);
      if (element) {
        resolve(element);
        return;
      }
      
      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          observer.disconnect();
          resolve(el);
        }
      });
      
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
      
      setTimeout(() => {
        observer.disconnect();
        resolve(null);
      }, timeout);
    });
  };
  
  try {
    await waitForElement('.price-chart-container');
    await new Promise(resolve => setTimeout(resolve, 500));
    const priceChart = await captureChart('.price-chart-container');
    if (priceChart) chartImages.push(priceChart);
    
    await waitForElement('.annual-performance-chart');
    await new Promise(resolve => setTimeout(resolve, 500));
    const annualChart = await captureChart('.annual-performance-chart');
    if (annualChart) chartImages.push(annualChart);
    
    await waitForElement('.analyst-sentinel-chart');
    await new Promise(resolve => setTimeout(resolve, 500));
    const analystChart = await captureChart('.analyst-sentinel-chart');
    if (analystChart) chartImages.push(analystChart);
  } catch (error) {
    logger.warn('Some charts could not be captured for PDF', { error });
  }
  
  try {
    const blob = await generatePDF(ticker, data, report, chartImages);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${ticker}_Analyst_Report_${new Date().toISOString().split('T')[0]}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    logger.error('PDF generation failed', error instanceof Error ? error : new Error(String(error)));
    throw error;
  }
};
