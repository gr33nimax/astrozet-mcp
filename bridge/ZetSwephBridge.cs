using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace AstroZetBridge
{
    internal static class Native
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern bool SetDllDirectory(string lpPathName);

        [DllImport("swedll32.dll", EntryPoint = "_swe_set_ephe_path@4", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern void swe_set_ephe_path(string path);

        [DllImport("swedll32.dll", EntryPoint = "_swe_version@4", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern IntPtr swe_version(StringBuilder svers);

        [DllImport("swedll32.dll", EntryPoint = "_swe_julday@24", CallingConvention = CallingConvention.StdCall)]
        public static extern double swe_julday(int year, int month, int day, double hour, int gregflag);

        [DllImport("swedll32.dll", EntryPoint = "_swe_revjul@28", CallingConvention = CallingConvention.StdCall)]
        public static extern void swe_revjul(double tjd, int gregflag, out int year, out int month, out int day, out double hour);

        [DllImport("swedll32.dll", EntryPoint = "_swe_calc_ut@24", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_calc_ut(double tjd_ut, int ipl, int iflag, double[] xx, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_houses_ex@40", CallingConvention = CallingConvention.StdCall)]
        public static extern int swe_houses_ex(double tjd_ut, int iflag, double geolat, double geolon, int hsys, double[] cusps, double[] ascmc);

        [DllImport("swedll32.dll", EntryPoint = "_swe_fixstar_ut@24", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_fixstar_ut(StringBuilder star, double tjd_ut, int iflag, double[] xx, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_fixstar_mag@12", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_fixstar_mag(StringBuilder star, out double mag, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_rise_trans@52", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_rise_trans(double tjd_ut, int ipl, string starname, int epheflag, int rsmi, double[] geopos, double atpress, double attemp, out double tret, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_pheno_ut@24", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_pheno_ut(double tjd_ut, int ipl, int iflag, double[] attr, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_sol_eclipse_when_glob@28", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_sol_eclipse_when_glob(double tjd_start, int ifl, int ifltype, double[] tret, int backward, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_lun_eclipse_when@28", CallingConvention = CallingConvention.StdCall, CharSet = CharSet.Ansi)]
        public static extern int swe_lun_eclipse_when(double tjd_start, int ifl, int ifltype, double[] tret, int backward, StringBuilder serr);

        [DllImport("swedll32.dll", EntryPoint = "_swe_deltat@8", CallingConvention = CallingConvention.StdCall)]
        public static extern double swe_deltat(double tjd);

        [DllImport("swedll32.dll", EntryPoint = "_swe_get_ayanamsa_ut@8", CallingConvention = CallingConvention.StdCall)]
        public static extern double swe_get_ayanamsa_ut(double tjd_ut);

        [DllImport("swedll32.dll", EntryPoint = "_swe_close@0", CallingConvention = CallingConvention.StdCall)]
        public static extern void swe_close();
    }

    internal static class Program
    {
        private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
        private const int SEFLG_SWIEPH = 2;
        private const int SEFLG_SPEED = 256;
        private const int SE_GREG_CAL = 1;

        private static string Fmt(double v)
        {
            return v.ToString("G17", Inv);
        }

        private static double ParseD(string s)
        {
            return double.Parse(s, Inv);
        }

        private static int ParseI(string s)
        {
            return int.Parse(s, Inv);
        }

        private static string Sanitize(string s)
        {
            if (s == null) return "";
            return s.Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' ').Trim();
        }

        private static int Main(string[] args)
        {
            string zetDir = args.Length > 0 && args[0].Length > 0
                ? args[0]
                : (Environment.GetEnvironmentVariable("ZET9_DIR") ?? @"C:\ZET 9");
            string swissDir = Path.Combine(zetDir, "Swiss");

            Console.InputEncoding = new UTF8Encoding(false);
            Console.OutputEncoding = new UTF8Encoding(false);

            if (!Directory.Exists(zetDir) || !File.Exists(Path.Combine(zetDir, "swedll32.dll")))
            {
                Console.Error.WriteLine("swedll32.dll not found in " + zetDir);
                return 2;
            }

            Native.SetDllDirectory(zetDir);
            Native.swe_set_ephe_path(swissDir);

            string line;
            while ((line = Console.ReadLine()) != null)
            {
                if (line.Length == 0) continue;
                string[] parts = line.Split('\t');
                string cmd = parts[0];
                try
                {
                    if (cmd == "quit")
                    {
                        Console.Out.WriteLine("OK\tbye");
                        Console.Out.Flush();
                        break;
                    }
                    string resp = Handle(cmd, parts);
                    Console.Out.WriteLine(resp);
                }
                catch (Exception ex)
                {
                    Console.Out.WriteLine("ERR\t" + Sanitize(ex.Message));
                }
                Console.Out.Flush();
            }

            try { Native.swe_close(); } catch { }
            return 0;
        }

        private static string Handle(string cmd, string[] p)
        {
            if (cmd == "version")
            {
                StringBuilder sb = new StringBuilder(256);
                Native.swe_version(sb);
                return "OK\t" + Sanitize(sb.ToString());
            }
            if (cmd == "julday")
            {
                // julday year month day hour [gregflag]
                int y = ParseI(p[1]);
                int m = ParseI(p[2]);
                int d = ParseI(p[3]);
                double h = ParseD(p[4]);
                int gf = p.Length > 5 ? ParseI(p[5]) : SE_GREG_CAL;
                double jd = Native.swe_julday(y, m, d, h, gf);
                return "OK\t" + Fmt(jd);
            }
            if (cmd == "revjul")
            {
                // revjul jd [gregflag]
                double jd = ParseD(p[1]);
                int gf = p.Length > 2 ? ParseI(p[2]) : SE_GREG_CAL;
                int y, m, d;
                double h;
                Native.swe_revjul(jd, gf, out y, out m, out d, out h);
                return "OK\t" + y.ToString(Inv) + "\t" + m.ToString(Inv) + "\t" + d.ToString(Inv) + "\t" + Fmt(h);
            }
            if (cmd == "calc")
            {
                // calc jd ipl [iflag]
                double jd = ParseD(p[1]);
                int ipl = ParseI(p[2]);
                int iflag = p.Length > 3 ? ParseI(p[3]) : (SEFLG_SWIEPH | SEFLG_SPEED);
                double[] xx = new double[6];
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_calc_ut(jd, ipl, iflag, xx, serr);
                if (rc < 0)
                {
                    return "ERR\t" + Sanitize(serr.ToString());
                }
                return "OK\t" + rc.ToString(Inv) + "\t" + Fmt(xx[0]) + "\t" + Fmt(xx[1]) + "\t" + Fmt(xx[2]) + "\t" + Fmt(xx[3]) + "\t" + Fmt(xx[4]) + "\t" + Fmt(xx[5]) + "\t" + Sanitize(serr.ToString());
            }
            if (cmd == "batch_calc")
            {
                // batch_calc iflag ipl1,ipl2,... jd1,jd2,...
                // returns OK\trow1|row2... where row is lon,spd;lon,spd;...
                int iflag = ParseI(p[1]);
                string[] iplStrs = p[2].Split(',');
                string[] jdStrs = p[3].Split(',');
                int[] ipls = new int[iplStrs.Length];
                for (int i = 0; i < iplStrs.Length; i++) ipls[i] = ParseI(iplStrs[i]);

                double[] xx = new double[6];
                StringBuilder serr = new StringBuilder(256);
                StringBuilder outSb = new StringBuilder();
                outSb.Append("OK\t");
                for (int j = 0; j < jdStrs.Length; j++)
                {
                    if (j > 0) outSb.Append('|');
                    double jd = ParseD(jdStrs[j]);
                    for (int i = 0; i < ipls.Length; i++)
                    {
                        if (i > 0) outSb.Append(';');
                        serr.Length = 0;
                        int rc = Native.swe_calc_ut(jd, ipls[i], iflag, xx, serr);
                        if (rc < 0)
                        {
                            outSb.Append("NaN,NaN,NaN");
                        }
                        else
                        {
                            outSb.Append(Fmt(xx[0]));
                            outSb.Append(',');
                            outSb.Append(Fmt(xx[3]));
                            outSb.Append(',');
                            outSb.Append(Fmt(xx[1]));
                        }
                    }
                }
                return outSb.ToString();
            }
            if (cmd == "houses")
            {
                // houses jd lat lon hsys [iflag]
                double jd = ParseD(p[1]);
                double lat = ParseD(p[2]);
                double lon = ParseD(p[3]);
                int hsys = (int)p[4][0];
                int iflag = p.Length > 5 ? ParseI(p[5]) : SEFLG_SWIEPH;
                double[] cusps = new double[13];
                double[] ascmc = new double[10];
                int rc = Native.swe_houses_ex(jd, iflag, lat, lon, hsys, cusps, ascmc);
                if (rc < 0)
                {
                    return "ERR\tswe_houses_ex failed: " + rc.ToString(Inv);
                }
                StringBuilder sb = new StringBuilder();
                sb.Append("OK\t");
                for (int i = 1; i <= 12; i++)
                {
                    if (i > 1) sb.Append(',');
                    sb.Append(Fmt(cusps[i]));
                }
                sb.Append('\t');
                for (int i = 0; i < 8; i++)
                {
                    if (i > 0) sb.Append(',');
                    sb.Append(Fmt(ascmc[i]));
                }
                return sb.ToString();
            }
            if (cmd == "fixstar")
            {
                // fixstar jd name [iflag]
                double jd = ParseD(p[1]);
                StringBuilder starName = new StringBuilder(p[2], 256);
                int iflag = p.Length > 3 ? ParseI(p[3]) : SEFLG_SWIEPH;
                double[] xx = new double[6];
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_fixstar_ut(starName, jd, iflag, xx, serr);
                if (rc < 0)
                {
                    return "ERR\t" + Sanitize(serr.ToString());
                }
                double mag = 0.0;
                StringBuilder starMag = new StringBuilder(starName.ToString(), 256);
                StringBuilder serr2 = new StringBuilder(256);
                Native.swe_fixstar_mag(starMag, out mag, serr2);
                return "OK\t" + Sanitize(starName.ToString()) + "\t" + Fmt(xx[0]) + "\t" + Fmt(xx[1]) + "\t" + Fmt(mag);
            }
            if (cmd == "rise_trans")
            {
                // rise_trans jd ipl rsmi lon lat [alt] [epheflag]
                double jd = ParseD(p[1]);
                int ipl = ParseI(p[2]);
                int rsmi = ParseI(p[3]);
                double lon = ParseD(p[4]);
                double lat = ParseD(p[5]);
                double alt = p.Length > 6 ? ParseD(p[6]) : 0.0;
                int eflag = p.Length > 7 ? ParseI(p[7]) : SEFLG_SWIEPH;
                double[] geopos = new double[] { lon, lat, alt };
                double tret = 0.0;
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_rise_trans(jd, ipl, null, eflag, rsmi, geopos, 0.0, 0.0, out tret, serr);
                if (rc < 0)
                {
                    return "ERR\t" + Sanitize(serr.ToString());
                }
                return "OK\t" + Fmt(tret);
            }
            if (cmd == "pheno")
            {
                // pheno jd ipl [iflag]
                double jd = ParseD(p[1]);
                int ipl = ParseI(p[2]);
                int iflag = p.Length > 3 ? ParseI(p[3]) : SEFLG_SWIEPH;
                double[] attr = new double[20];
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_pheno_ut(jd, ipl, iflag, attr, serr);
                if (rc < 0)
                {
                    return "ERR\t" + Sanitize(serr.ToString());
                }
                return "OK\t" + Fmt(attr[0]) + "\t" + Fmt(attr[1]) + "\t" + Fmt(attr[2]) + "\t" + Fmt(attr[3]) + "\t" + Fmt(attr[4]);
            }
            if (cmd == "sol_eclipse")
            {
                // sol_eclipse jd_start [backward]
                double jd = ParseD(p[1]);
                int back = p.Length > 2 ? ParseI(p[2]) : 0;
                double[] tret = new double[10];
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_sol_eclipse_when_glob(jd, SEFLG_SWIEPH, 0, tret, back, serr);
                if (rc < 0) return "ERR\t" + Sanitize(serr.ToString());
                return "OK\t" + rc.ToString(Inv) + "\t" + Fmt(tret[0]) + "\t" + Fmt(tret[1]) + "\t" + Fmt(tret[2]) + "\t" + Fmt(tret[3]) + "\t" + Fmt(tret[4]);
            }
            if (cmd == "lun_eclipse")
            {
                // lun_eclipse jd_start [backward]
                double jd = ParseD(p[1]);
                int back = p.Length > 2 ? ParseI(p[2]) : 0;
                double[] tret = new double[10];
                StringBuilder serr = new StringBuilder(256);
                int rc = Native.swe_lun_eclipse_when(jd, SEFLG_SWIEPH, 0, tret, back, serr);
                if (rc < 0) return "ERR\t" + Sanitize(serr.ToString());
                return "OK\t" + rc.ToString(Inv) + "\t" + Fmt(tret[0]) + "\t" + Fmt(tret[1]) + "\t" + Fmt(tret[2]) + "\t" + Fmt(tret[3]) + "\t" + Fmt(tret[4]) + "\t" + Fmt(tret[5]);
            }
            if (cmd == "deltat")
            {
                double jd = ParseD(p[1]);
                return "OK\t" + Fmt(Native.swe_deltat(jd));
            }
            if (cmd == "ayanamsa")
            {
                double jd = ParseD(p[1]);
                return "OK\t" + Fmt(Native.swe_get_ayanamsa_ut(jd));
            }
            return "ERR\tunknown command: " + Sanitize(cmd);
        }
    }
}
